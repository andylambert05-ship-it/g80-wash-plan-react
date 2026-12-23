export default function ProgressCount({ done, total }) {
  const pct = total ? Math.round(100 * done / total) : 0
  return <span className="prog-ct">{done} of {total} completed · {pct}%</span>
}
