import { getTranslations } from "next-intl/server";
import { db } from "@/lib/db";
import { currentUserId } from "@/lib/auth/session";
import { acceptInvite } from "@/app/actions/invite";
import { Logo } from "@/components/Logo";

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const t = await getTranslations();
  const invite = await db.invite.findUnique({ where: { token }, include: { workspace: true } });
  const valid = invite && !invite.acceptedAt && invite.expiresAt > new Date();
  const userId = await currentUserId();
  const me = userId ? await db.user.findUnique({ where: { id: userId } }) : null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <Logo className="mb-6 text-xl" />
      <div className="card w-full max-w-md space-y-4">
        {!valid || error ? (
          <p className="text-red-700">{t("invite.invalid")}</p>
        ) : (
          <form action={acceptInvite.bind(null, token)} className="space-y-4">
            <h1 className="h1">{t("invite.title", { workspace: invite.workspace.name })}</h1>
            <p className="muted">{invite.email} · {t(`team.role_${invite.role}`)}</p>
            {me ? (
              <p className="muted">{t("invite.haveAccount", { email: me.email })}</p>
            ) : (
              <>
                <div><label className="label" htmlFor="name">{t("auth.name")}</label><input id="name" name="name" required className="input" /></div>
                <div><label className="label" htmlFor="password">{t("auth.password")}</label><input id="password" name="password" type="password" minLength={8} required className="input" /></div>
              </>
            )}
            <button className="btn-primary w-full">{t("invite.accept")}</button>
          </form>
        )}
      </div>
    </div>
  );
}
