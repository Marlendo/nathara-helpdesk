import { useEffect, useState } from "react";
import { getLoader } from "../lib/api";

type Article = { id: string; title: string; status?: string };
type KbData = { rows: Article[] };

/** Basis pengetahuan — loader RSC → GET /v1/loaders/kb. */
export function KbPage() {
  const [data, setData] = useState<KbData | null>(null);
  useEffect(() => {
    getLoader<KbData>("/kb").then((res) => {
      if (res.ok && res.data) setData(res.data);
    });
  }, []);
  return (
    <section className="nh-page">
      <p className="nh-eyebrow">Nathara HelpDesk</p>
      <h1>Basis Pengetahuan</h1>
      <div className="nh-panel">
        {data?.rows.length ? (
          <ul>
            {data.rows.map((a) => <li key={a.id}>{a.title}</li>)}
          </ul>
        ) : <p className="nh-muted">Belum ada artikel.</p>}
      </div>
    </section>
  );
}
