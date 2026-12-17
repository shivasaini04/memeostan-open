import styles from "./share.module.css";

/** The way in from a shared link: the idea, and today's law. */
export default function Invite({ law }: { law: string }) {
  return (
    <section className="card purple">
      <p>Pick a side on today’s silly law. Argue with someone who picked the other side, three lines each. The country decides who won. Win, and you rise to the throne.</p>
      <h2>Today: {law}</h2>
      <a className={`btn yellow ${styles.button}`} href="/">Obey or rebel?</a>
      <p className="small">One tap. No sign-up.</p>
    </section>
  );
}
