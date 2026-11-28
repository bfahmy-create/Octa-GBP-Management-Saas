// Creates a demo owner account with sample locations and reviews.
//   npm run db:seed   ->   log in as demo@octa.app / octa-demo-2026
import { db } from "../src/lib/db";
import { signUp } from "../src/lib/services/workspace";
import { syncWorkspace } from "../src/lib/services/sync";

async function main() {
  const email = "demo@octa.app";
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    console.log("Demo user already exists");
    return;
  }
  const { workspace } = await signUp({
    name: "Demo Owner", email, password: "octa-demo-2026", company: "Bloom Dental Group",
    locale: "en", timeZone: "Asia/Dubai", currency: "AED", isAgency: false,
  });
  await db.locationGroup.createMany({ data: [{ workspaceId: workspace.id, name: "UAE" }, { workspaceId: workspace.id, name: "International" }] });
  const r = await syncWorkspace(workspace.id);
  const groups = await db.locationGroup.findMany({ where: { workspaceId: workspace.id } });
  const uae = groups.find((g) => g.name === "UAE")!;
  await db.location.updateMany({ where: { workspaceId: workspace.id, country: "AE" }, data: { groupId: uae.id } });
  await db.location.updateMany({ where: { workspaceId: workspace.id, groupId: null }, data: { groupId: groups.find((g) => g.name === "International")!.id } });
  const count = await db.location.count({ where: { workspaceId: workspace.id, managed: true } });
  await db.subscription.update({ where: { workspaceId: workspace.id }, data: { locationQuantity: count } });
  console.log(`Seeded demo workspace with ${count} locations and ${r.newReviews} reviews`);
}

main().finally(() => db.$disconnect());
