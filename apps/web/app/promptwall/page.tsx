import Link from "next/link";
import PromptWall from "../../components/PromptWall.tsx";

export default function Page() {
  return <main>
    <nav className="tool-nav standalone-tools" aria-label="Tools"><Link href="/">MergeGuard</Link><Link href="/cloakshot">CloakShot</Link></nav>
    <PromptWall />
  </main>;
}
