function design(
  m: {
    code?: string;
    notice?: string;
    fee: boolean;
    subject: string;
    card?: {
      student: string;
      label: string;
      total: number;
      paid: number;
      balance: number;
      due: string;
    };
  },
  site: string,
  link: string,
) {
  const escape = (s: string) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const soon = [
    "Fee reminder",
    "Upcoming fee deadline",
    "Please check the due date and remaining balance in Hostel Fees. If you need more time, contact hostel management before the deadline.",
  ];
  const late = [
    "Overdue",
    "A hostel fee is overdue",
    "Please check the outstanding balance in Hostel Fees. If you have already paid, check your payment history before making another payment.",
  ];
  const variants: Record<string, string[]> = {
    new: [
      "Hostel fees",
      "New fee added",
      "A new fee has been added. Please review the amount and due date below.",
    ],
    before7: soon,
    before3: soon,
    before1: soon,
    due: [
      "Fee reminder",
      "Hostel fee due today",
      "Please sign in to check the remaining balance and arrange payment today. If you have already paid, check your payment history first.",
    ],
    late,
    late3: late,
    late7: late,
    extended: [
      "Hostel fees",
      "Payment deadline extended",
      "The due date for a hostel fee has changed. Sign in to see the revised deadline.",
    ],
    partial: [
      "Payment update",
      "Partial payment received",
      "Thank you for your payment. The summary below includes all payments recorded for this fee.",
    ],
    paid: [
      "Payment update",
      "Payment received in full",
      "Thank you. We recorded full payment for a hostel fee. You can review the payment and any other outstanding fees in your account.",
    ],
    family: [
      "Hostel news",
      "Announcement",
      m.notice || "A new announcement is available in your hostel inbox.",
    ],
    test: [
      "Email setup",
      "Your email is connected",
      "This test confirms that Majilis Hostel Cloud can reach this address. You can now review your automatic notification settings.",
    ],
  };
  const key = m.code || "";
  const [tag, title, body] = variants[key] || [
    "Hostel update",
    m.subject,
    m.notice || "Sign in to review your latest hostel update.",
  ];
  const payment = key === "paid" || key === "partial";
  const [accent, bg] =
    tag === "Overdue"
      ? ["#a42b28", "#fceae7"]
      : payment || key === "test"
        ? ["#006856", "#dcf6ed"]
        : ["#104fab", "#e6f0ff"];
  const action = m.fee
    ? payment
      ? "Review payment"
      : "View hostel fees"
    : "Open dashboard";
  const logo = new URL("/icons/icon-192.png", site).href;
  const tip = m.fee
    ? "This private summary covers one fee at the time of sending. Sign in for the latest records. Please do not forward this email."
    : "Use your registered account to open the hostel dashboard.";
  let cardHtml = "",
    lines: string[] = [];
  if (m.fee) {
    const c = m.card;
    if (
      !c ||
      !c.student ||
      ![c.total, c.paid, c.balance].every(Number.isFinite) ||
      !c.due
    )
      throw Error("No authorized summary");
    const money = (v: number) =>
      new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
      }).format(v);
    const date = new Date(c.due + "T00:00:00Z").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
    const rows = [
      ["Student", c.student],
      ["Total fee", money(c.total)],
      ["Amount paid", money(c.paid)],
      ["Due date", date],
      ["Pending balance", money(c.balance)],
    ];
    lines = [
      "Payment summary · " + c.label,
      ...rows.map(([k, v]) => k + ": " + v),
    ];
    cardHtml = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;border:1px solid #d7e3f3;border-radius:14px;overflow:hidden;table-layout:fixed;border-collapse:separate">
    <tr><td colspan="2" style="padding:16px;background:#edf4ff;border-radius:13px 13px 0 0;color:#143868;overflow-wrap:anywhere"><div style="font-size:11px;letter-spacing:1.3px;font-weight:bold;color:#3561a3">PAYMENT SUMMARY</div><div style="font-size:17px;font-weight:bold;padding-top:5px">${escape(c.label)}</div></td></tr>
    ${rows
      .map(([k, v], i) => {
        const last = i === 4,
          style =
            "padding:13px 12px;border-top:1px solid #e2eaf5;vertical-align:top;overflow-wrap:anywhere;font-size:14px;background:" +
            (last ? (c.balance === 0 ? "#e2f7ef" : bg) : "#ffffff") +
            ";";
        return `<tr><td style="${style}color:#455e7b;font-weight:${last ? "bold" : "normal"}">${k}</td><td align="right" style="${style}font-weight:bold;color:${last ? (c.balance === 0 ? "#006856" : accent) : "#142e54"};font-size:${last ? 18 : 14}px">${escape(v)}</td></tr>`;
      })
      .join("")}</table>`;
  }

  const url = escape(link);
  const host = escape(new URL(site).hostname);
  return {
    subject: "Majilis Hostel Cloud · " + title,
    textContent: [
      "Majilis Hostel Cloud",
      title,
      body,
      ...(lines.length ? [lines.join("\n")] : []),
      action + "\n" + link,
      tip,
      "Hostel Administration",
    ].join("\n\n"),
    htmlContent: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>
 <style>@media only screen and (max-width:520px){.frame{padding:16px 10px!important}.pad{padding:24px 20px!important}.brand{font-size:17px!important}.heading{font-size:26px!important;line-height:32px!important}.cta{display:block!important;text-align:center}}</style></head>
 <body style="margin:0;background:#eff4fb;font-family:Arial,Helvetica,sans-serif;color:#162e4e">
 <div style="display:none;max-height:0;overflow:hidden">${escape(body.slice(0, 105))}</div>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eff4fb"><tr><td align="center" class="frame" style="padding:40px 16px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#fff;border:1px solid #d8e3f2;border-radius:20px;overflow:hidden">
 <tr><td class="pad" bgcolor="#0c2855" style="padding:24px 36px;border-radius:19px 19px 0 0;border-bottom:4px solid #44c5ed">
 <table role="presentation" cellspacing="0" cellpadding="0"><tr><td width="66"><img src="${escape(logo)}" alt="" width="52" height="52" style="display:block;border-radius:14px"></td><td style="color:white;font-size:21px;font-weight:bold" class="brand">Majilis Hostel Cloud<div style="font-size:12px;letter-spacing:1.4px;color:#b5dafa;padding-top:5px;font-weight:normal">HOSTEL ADMINISTRATION</div></td></tr></table></td></tr>
 <tr><td class="pad" style="padding:36px 36px 28px">
 <span style="display:inline-block;background:${bg};color:${accent};font-size:12px;font-weight:bold;letter-spacing:1px;border-radius:20px;padding:7px 12px">${escape(tag.toUpperCase())}</span>
 <h1 class="heading" style="margin:16px 0 12px;color:#102950;font-size:32px;line-height:39px;letter-spacing:-.7px">${escape(title)}</h1>
 <p style="margin:0 0 26px;font-size:16px;line-height:26px;color:#415675;overflow-wrap:anywhere">${escape(body).replace(/\r?\n/g, "<br>")}</p>
 ${cardHtml}
 <a href="${url}" class="cta" style="display:inline-block;text-decoration:none;color:#fff;background:#1158c5;border:1px solid #1158c5;padding:15px 24px;border-radius:10px;font-size:16px;font-weight:bold">${action} &nbsp; &rarr;</a>
 <p style="margin:26px 0 0;border-top:1px solid #dfe7f2;padding-top:20px;font-size:14px;line-height:22px;color:#526985">${tip}</p>
 </td></tr>
 <tr><td class="pad" bgcolor="#f7faff" style="padding:20px 36px;border-top:1px solid #e5edf7;border-radius:0 0 19px 19px;font-size:13px;color:#506684;line-height:21px;overflow-wrap:anywhere">If the button doesn’t open, visit <a style="color:#1158c5" href="${url}">${host}</a>.<br>Never share your password or verification code.</td></tr>
 </table></td></tr></table></body></html>`,
  };
}
// Supabase Edge Function hc14-mail. Deploy with JWT verification off only for this function.
// The dedicated high-entropy header below is required on every request.
const env = (key: string) => Deno.env.get(key)?.trim() || "";
Deno.serve(async (req: Request) => {
  const secret = env("HC14_DISPATCH_SECRET");
  if (
    req.method !== "POST" ||
    secret.length < 32 ||
    req.headers.get("x-hc14-secret") !== secret
  )
    return new Response(null, { status: 403 });
  const key = env("BREVO_API_KEY"),
    from = env("HC14_FROM"),
    site = env("HC14_SITE"),
    service = env("SUPABASE_SERVICE_ROLE_KEY");
  if (
    !key ||
    !from.includes("@") ||
    !/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(site) ||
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
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw Error("Queue unavailable");
    return res.status === 204 ? null : await res.json();
  }
  const jobs = await rpc("hc14_claim", {});
  let accepted = 0;
  for (const m of jobs) {
    const link = new URL(m.fee ? "/?view=fees#dashboard" : "/#dashboard", site)
      .href;
    let code = 0;
    try {
      if (m.fee) {
        m.card = await rpc("hc15_email_card", {
          p_job: m.id,
          p_address: m.email,
        });
        if (!m.card) continue;
      }
      const result = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          "api-key": key,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: "Majilis Hostel Cloud", email: from },
          to: [{ email: m.email }],
          ...design(m, site, link),
        }),
      });
      code = result.status;
      await result.body?.cancel();
    } catch {
      /* A timeout may follow acceptance. Do not blindly resend. */
    }
    if (code === 201) accepted++;
    await rpc("hc14_finish", { p_id: m.id, p_status: code });
  }
  return Response.json({ processed: jobs.length, accepted });
});
