import styles from "./share.module.css";

/** The way in from a shared link: the idea, and today's law. */
export default function Invite({ law }: { law: string }) {
  return (
    <section className="card purple">
      <p>Memeostan is a country where nobody knows who you are. One law a day, and everyone votes. If rebels win, the best rival law takes the throne.</p>
      <h2>Today: {law}</h2>
      <a className={`btn yellow ${styles.button}`} href="/">Obey or rebel?</a>
      <p className="small">One tap. No sign-up.</p>
    </section>
  );
}
