/**
 * Reservation business logic and persistence: overlap detection, status
 * assignment and per-user listing. No knowledge of HTTP; failures are raised
 * as HttpError instances that the global error middleware translates.
 * This is the only layer that touches ReservationModel.
 */
import { Types } from "mongoose";

import { badRequest, conflict, forbidden, notFound } from "../errors/http-error.ts";
import { ReservationModel, type IReservation } from "../models/reservation.model.ts";
import { findResourceById } from "./resource.service.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import type { CreateReservationDto, Reservation, ReservationStatus } from "../types/reservation.ts";
import type { Resource } from "../types/resource.ts";

/** A reservation in one of these states still occupies its time block. */
const ACTIVE_STATUSES: readonly ReservationStatus[] = ["PENDING", "CONFIRMED"];

/** Canonical 24-character hexadecimal form of a MongoDB ObjectId. */
const OBJECT_ID_PATTERN: RegExp = /^[0-9a-fA-F]{24}$/;

/** Status a reservation moves to when it is cancelled; it releases the time block. */
const CANCELLED_STATUS: ReservationStatus = "CANCELLED";

/** Status given to every newly created reservation. */
const INITIAL_STATUS: ReservationStatus = "PENDING";

const toReservation = (document: IReservation): Reservation => {
  return {
    id: document._id.toHexString(),
    resourceId: document.resourceId.toHexString(),
    userId: document.userId,
    startTime: document.startTime.toISOString(),
    endTime: document.endTime.toISOString(),
    status: document.status,
  };
};

/**
 * Ownership rule: a caller may act on a user's reservations only when they are
 * that user or an administrator. Call it before create and list.
 */
export const assertCanActAsUser = (actor: AuthenticatedUser, userId: string): void => {
  if (actor.role !== "ADMIN" && actor.userId !== userId) {
    throw forbidden("You may only manage your own reservations.");
  }
};

export const createReservation = async (input: CreateReservationDto): Promise<Reservation> => {
  const startTime: Date = new Date(input.startTime);
  const endTime: Date = new Date(input.endTime);

  if (endTime.getTime() <= startTime.getTime()) {
    throw badRequest("endTime must be later than startTime.", "VALIDATION_ERROR");
  }

  const resource: Resource | undefined = await findResourceById(input.resourceId);
  if (resource === undefined) {
    throw notFound(`Resource not found: ${input.resourceId}`);
  }
  if (!resource.isAvailable) {
    throw conflict(`Resource is not open for booking: ${input.resourceId}`, "RESOURCE_UNAVAILABLE");
  }

  const resourceObjectId: Types.ObjectId = new Types.ObjectId(resource.id);

  // Half-open comparison: a block ending exactly when another starts is free.
  const clashing: Pick<IReservation, "_id"> | null = await ReservationModel.exists({
    resourceId: resourceObjectId,
    status: { $in: ACTIVE_STATUSES },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  });
  if (clashing !== null) {
    throw conflict("Resource is already reserved for this time slot.", "DOUBLE_BOOKING");
  }

  const created: IReservation = await ReservationModel.create({
    resourceId: resourceObjectId,
    userId: input.userId,
    startTime,
    endTime,
    status: INITIAL_STATUS,
  });

  return toReservation(created);
};

/** Active reservations belonging to a user, earliest block first. */
export const listActiveReservationsForUser = async (
  userId: string,
): Promise<readonly Reservation[]> => {
  const documents: IReservation[] = await ReservationModel.find({
    userId,
    status: { $in: ACTIVE_STATUSES },
  }).sort({ startTime: 1 });
  return documents.map(toReservation);
};

/**
 * Moves an active reservation to CANCELLED, which frees its time block for
 * future overlap checks. Only the owner or an administrator may cancel. The
 * status condition is part of the update filter, so two concurrent cancels
 * cannot both succeed. A malformed id cannot match any document, so it is
 * treated as not found.
 */
export const cancelReservation = async (
  reservationId: string,
  actor: AuthenticatedUser,
): Promise<Reservation> => {
  if (!OBJECT_ID_PATTERN.test(reservationId)) {
    throw notFound(`Reservation not found: ${reservationId}`);
  }
  const reservationObjectId: Types.ObjectId = new Types.ObjectId(reservationId);

  const existing: IReservation | null = await ReservationModel.findOne({
    _id: reservationObjectId,
  }).select("userId");
  if (existing === null) {
    throw notFound(`Reservation not found: ${reservationId}`);
  }
  assertCanActAsUser(actor, existing.userId);

  const updated: IReservation | null = await ReservationModel.findOneAndUpdate(
    { _id: reservationObjectId, status: { $in: ACTIVE_STATUSES } },
    { $set: { status: CANCELLED_STATUS } },
    { returnDocument: "after" },
  );
  if (updated === null) {
    throw conflict("Reservation is already cancelled.", "INVALID_STATE_TRANSITION");
  }
  return toReservation(updated);
};
