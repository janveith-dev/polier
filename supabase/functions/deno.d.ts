// Die wenigen Stellen der Deno-Laufzeit, die die Serverfunktionen nutzen.
// Nur für die Typprüfung mit tsc; zur Laufzeit bringt Deno alles selbst mit.
declare namespace Deno {
  interface Conn {
    read(puffer: Uint8Array): Promise<number | null>
    write(daten: Uint8Array): Promise<number>
    close(): void
  }
  function connect(ziel: { hostname: string; port: number }): Promise<Conn>
  function connectTls(ziel: { hostname: string; port: number }): Promise<Conn>
  function startTls(leitung: Conn, ziel: { hostname: string }): Promise<Conn>
  function serve(antworten: (anfrage: Request) => Response | Promise<Response>): unknown
  const env: { get(name: string): string | undefined }
}
