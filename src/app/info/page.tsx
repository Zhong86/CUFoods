export default function InfoPage() {
  return (
    <div className="card mx-auto max-w-2xl space-y-3 p-8">
      <h1 className="text-2xl font-bold">How CU Foods works</h1>
      <ol className="list-decimal space-y-2 pl-5 text-muted">
        <li>Pick a tenant and choose dine-in, pickup or delivery (whichever they offer).</li>
        <li>Choose a time slot later today. Each tenant runs fixed cycles, e.g. every 30 minutes.</li>
        <li>Your food is ready exactly at that slot. Full slots can&apos;t be booked.</li>
      </ol>
    </div>
  );
}
