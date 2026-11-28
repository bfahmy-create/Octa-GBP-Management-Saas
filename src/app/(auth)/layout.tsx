import Link from "next/link";
import { Logo } from "@/components/Logo";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <Link href="/"><Logo className="text-xl" /></Link>
        <LocaleSwitcher />
      </div>
      <div className="card w-full max-w-md">{children}</div>
    </div>
  );
}
