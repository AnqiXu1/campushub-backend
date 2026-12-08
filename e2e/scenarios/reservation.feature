Feature: Campus Resource Reservation Engine
  Students browse campus resources and reserve them for a time window.
  A resource cannot be reserved twice for overlapping time windows.
  Reservation endpoints require a bearer token; the student's browser holds a valid one.

  Scenario: Student successfully reserves an available study room
    Given a student is on the CampusHub home page
    When they filter resources by type "ROOM"
    And they select "Study Room 302"
    And they submit a reservation for tomorrow from "10:00 AM" to "11:00 AM"
    Then they should see a "Booked Study Room 302." success message
    And the reservation should appear in their "My bookings" list

  Scenario: Student receives conflict alert on double-booking
    Given a resource "3D Printer A" is already reserved tomorrow from "2:00 PM" to "3:00 PM"
    And a student is on the CampusHub home page
    When they select "3D Printer A"
    And they submit a reservation for tomorrow from "2:00 PM" to "3:00 PM"
    Then the system should display a conflict alert "This resource is already reserved for the selected time window."
    And the reservation request should not be created
