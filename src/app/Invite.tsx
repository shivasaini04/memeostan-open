import styles from "./share.module.css";

/** The way in from a shared link: the idea, and today's law. */
export default function Invite({ law }: { law: string }) {
  return (
    <section className="card purple">
      <p>Pick a side on today’s silly law. Beat the other side’s line with one comeback. Strangers judge whose is funnier, and the funniest rebel can take the throne.</p>
      <h2>Today: {law}</h2>
      <a className={`btn yellow ${styles.button}`} href="/">Obey or rebel?</a>
      <p className="small">One tap. No sign-up.</p>
    </section>
  );
}
