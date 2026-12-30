// Supabase Edge Function hc15-wa
const env = (key: string) => Deno.env.get(key)?.trim() || "";
Deno.serve(async (req: Request) => {
  const secret = env("HC15_DISPATCH_SECRET");
  if (
    req.method !== "POST" ||
    secret.length < 32 ||
    req.headers.get("x-hc15-secret") !== secret
  )
    return new Response(null, { status: 403 });
  const token = env("META_WA_TOKEN"),
    phone = env("META_PHONE_ID"),
    version = env("META_GRAPH_VERSION"),
    service = env("SUPABASE_SERVICE_ROLE_KEY");
  if (
    !token ||
    !/^\d+$/.test(phone) ||
    !/^v\d+\.\d+$/.test(version) ||
    !service
  )
    return new Response("Missing configuration", { status: 503 });
  async function rpc(name: string, body: object) {
    const res = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: {
        apikey: service,
        authorization: "Bearer " + service,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw Error("Queue unavailable");
    return res.status === 204 ? null : await res.json();
  }
  const jobs = await rpc("hc15_claim", {});
  let accepted = 0;
  for (const m of jobs) {
    const kind =
      m.code === "family"
        ? "announcement"
        : m.code === "partial"
          ? "partial"
          : m.code === "paid"
            ? "paid"
            : m.code.startsWith("late")
              ? "overdue"
              : "fee";
    const template = {
      name: "hc15_" + kind,
      language: { code: env("META_LANGUAGE") || "en_US" },
      ...(kind === "announcement"
        ? {
            components: [
              {
                type: "body",
                parameters: [
                  {
                    type: "text",
                    text: String(m.notice || "Please check your inbox.")
                      .replace(/\s+/g, " ")
                      .slice(0, 850),
                  },
                ],
              },
            ],
          }
        : {}),
    };
    let status = 0;
    try {
      const res = await fetch(
        "https://graph.facebook.com/" + version + "/" + phone + "/messages",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(8500),
          headers: {
            authorization: "Bearer " + token,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: m.phone.slice(1),
            type: "template",
            template,
          }),
        },
      );
      status =
        res.status === 200
          ? (await res.json()).messages?.[0]?.id
            ? 200
            : 0
          : res.status;
    } catch {}
    if (status === 200) accepted++;
    await rpc("hc15_finish", { p_id: m.id, p_status: status });
  }
  return Response.json({ processed: jobs.length, accepted });
});
