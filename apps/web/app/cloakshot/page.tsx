import Link from "next/link";
import CloakShot from "../../components/CloakShot.tsx";

export default function Page() {
  return <main>
    <nav className="tool-nav standalone-tools" aria-label="Tools"><Link href="/">MergeGuard</Link><Link href="/promptwall">PromptWall</Link></nav>
    <CloakShot />
  </main>;
}
