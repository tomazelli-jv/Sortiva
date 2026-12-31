"use client";
import Link from "next/link";
export default function Failure({ reset }: { reset: () => void }) {
  return (
    <main role="alert" className="qaRecovery">
      <strong>Sortiva</strong>
      <h1>Não foi possível abrir esta página</h1>
      <p>
        Se você confirmou uma reserva, consulte seus números antes de repetir a
        operação.
      </p>
      <button onClick={reset}>Tentar novamente</button>
      <Link href="/meus-numeros">Meus números</Link>
    </main>
  );
}
