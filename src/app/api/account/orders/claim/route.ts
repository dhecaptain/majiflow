import { asCustomer, invalid, readJson } from "@/lib/server/account-http";
import { CLAIM_BATCH_LIMIT, claimGuestOrders } from "@/lib/server/order-store";

export const dynamic = "force-dynamic";

/**
 * Move guest orders placed on this device into the signed-in customer's
 * account. Body: `{ orderIds: string[] }`. Only orders placed with the
 * account's phone number, not yet owned by anyone, are moved.
 */
export async function POST(request: Request) {
  return asCustomer("claim guest orders", async (user) => {
    const parsed = await readJson(request);
    if (!parsed.ok) return parsed.response;
    const raw = (parsed.body as { orderIds?: unknown } | null)?.orderIds;
    if (
      !Array.isArray(raw) ||
      raw.length === 0 ||
      raw.length > CLAIM_BATCH_LIMIT ||
      !raw.every((id) => typeof id === "string" && id.length > 0 && id.length <= 200)
    ) {
      return invalid({ orderIds: `Send between 1 and ${CLAIM_BATCH_LIMIT} order ids.` });
    }
    const result = await claimGuestOrders(raw as string[], user);
    return Response.json(result);
  });
}
