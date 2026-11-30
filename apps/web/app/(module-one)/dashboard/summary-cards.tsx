import {
  netWorth,
  profileTotals,
  type FinancialProfile,
} from "../../../lib/profile";
import { money } from "./data";
import styles from "./tracker-overview.module.css";

export default function SummaryCards({
  onReport,
  profile,
  holdingsValue,
  holdingsLoading,
}: {
  onReport?: () => void;
  profile: FinancialProfile;
  /**
   * Phase 6: the holdings' current value from the portfolio summary
   * (null while it is still loading or failed to price). The net
   * worth here is the single `netWorth` definition in lib/profile.ts
   * — cash + holdings at current value − debt — the same figure the
   * hero shows, never the old cost-basis total.
   */
  holdingsValue?: number | null;
  /** Phase 6: the portfolio summary is still loading. */
  holdingsLoading?: boolean;
}) {
  const { savings } = profileTotals(profile);
  const worth = netWorth(profile, holdingsValue ?? null);

  return (
    <section aria-labelledby="account-snapshot">
      <div className={styles.panelHeading}>
        <h2 id="account-snapshot">Account snapshot</h2>
        {onReport && (
          <button
            type="button"
            className="dash-small-button"
            onClick={onReport}
          >
            View report
          </button>
        )}
      </div>
      <dl className={styles.snapshotStats}>
        <div>
          <dt>Total savings · reported</dt>
          <dd>
            {profile.current_savings === null ? "Not recorded" : money(savings)}
          </dd>
        </div>
        <div>
          <dt>Net worth · current value</dt>
          <dd title="Cash plus holdings at current value minus reported debt">
            {worth === null
              ? holdingsLoading
                ? "Loading…"
                : "Incomplete profile"
              : money(worth)}
          </dd>
        </div>
        {profile.payday != null && (
          <div className={styles.snapshotPayday}>
            <dt>Payday</dt>
            <dd>Day {profile.payday} of each month</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
