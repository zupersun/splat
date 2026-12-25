export function HomePage() {
  return (
    <main className="page">
      <h1>Splat Scanner</h1>
      <p>Turn something in front of you into a 3D object, using your phone’s camera.</p>
      <a className="button primary" href="/scan">
        Scan something
      </a>
      <a className="button" href="/view">
        Open a 3D file
      </a>
      <a className="small" href="/licenses.md">
        Software this uses
      </a>
    </main>
  );
}
