import { useState, type FormEvent, type ReactElement } from "react";

import { clearAccessToken, getAccessToken, saveAccessToken } from "../utils/auth-token.ts";
import styles from "./AccessTokenPanel.module.css";

interface AccessTokenPanelProps {
  /** Called after the stored token changed, so dependent data can reload. */
  readonly onChange: () => void;
}

/** Lets the user paste the bearer token that the API requires for reservations. */
const AccessTokenPanel = ({ onChange }: AccessTokenPanelProps): ReactElement => {
  const [hasToken, setHasToken] = useState<boolean>(getAccessToken() !== null);
  const [draft, setDraft] = useState<string>("");
  const [saveFailed, setSaveFailed] = useState<boolean>(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (draft.trim() === "") {
      return;
    }
    const saved: boolean = saveAccessToken(draft);
    setSaveFailed(!saved);
    setHasToken(saved);
    setDraft("");
    onChange();
  };

  const handleRemove = (): void => {
    clearAccessToken();
    setHasToken(false);
    setSaveFailed(false);
    onChange();
  };

  return (
    <section className={styles["section"]} aria-labelledby="access-token-heading">
      <h2 id="access-token-heading" className={styles["heading"]}>
        Access token
      </h2>
      <p className={styles["hint"]}>
        {hasToken
          ? "A token is stored in this browser."
          : "Reservations require a bearer token for user-456."}
      </p>
      {saveFailed ? (
        <p className={styles["error"]}>This browser blocked storing the token.</p>
      ) : null}
      <form className={styles["form"]} onSubmit={handleSubmit}>
        <label className={styles["field"]}>
          Paste token
          <input
            type="password"
            autoComplete="off"
            value={draft}
            onChange={(event): void => setDraft(event.target.value)}
          />
        </label>
        <div className={styles["actions"]}>
          <button type="submit" disabled={draft.trim() === ""}>
            Save token
          </button>
          {hasToken ? (
            <button type="button" onClick={handleRemove}>
              Remove token
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
};

export default AccessTokenPanel;
