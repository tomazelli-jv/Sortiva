import Link from "next/link";
export default function Missing() {
  return (
    <main className="qaRecovery">
      <strong>Sortiva · 404</strong>
      <h1>Página indisponível</h1>
      <p>Confira o endereço ou consulte suas participações.</p>
      <Link href="/">Início</Link>
      <Link href="/meus-numeros">Meus números</Link>
    </main>
  );
}
