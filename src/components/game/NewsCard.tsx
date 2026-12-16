export default function NewsCard({ news }: { news: string[] }) {
  if (!news.length) return null;
  return (
    <section className="card news" aria-labelledby="news-title">
      <h2 id="news-title" className="label">Today in Memeostan</h2>
      <ul>
        {news.map(line => <li key={line}>{line}</li>)}
      </ul>
    </section>
  );
}
