/**
 * A signed-in admin with invented data, for the admin browser tests.
 * Every Supabase and portal API request is answered here; none leaves the browser.
 */

const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://mock.supabase.co";
const DAY = 86400000;
const NOW = Date.now();
const ago = (days) => new Date(NOW - days * DAY).toISOString();

const COMPANIES = [
  ["PT Samudra Lintas Nusantara", "Budi Santoso", "Direktur Operasional", "forwarder", "500-1000", "rfq", "Kuesioner Selesai"],
  ["Gudang Prima Sejahtera Abadi Internasional", "Siti Rahmawati Kusumaningrum", "Head of Warehouse & Distribution", "3pl", "1000+", "warehouse", "Draft Kuesioner"],
  ["Trans Jawa Mandiri", "Agus Wijaya", "Owner", "trucking", "100-500", "pod", "Inquiry Masuk"],
  ["PT Kirana Logistik", "Dewi Lestari", "Finance Manager", "courier", "1000+", "billing", "Meeting Scheduled"],
  ["Cakra Cargo", "Rizky Pratama", "Ops Manager", "forwarder", "<100", "margin", "Draft Kuesioner"],
  ["PT Bahari Ekspres", "Nina Hartono", "CEO", "inhouse", "100-500", "tracking", "Inquiry Masuk"],
];

const inquiries = COMPANIES.map(([company, name, role, type, volume, pain, status], i) => ({
  id: `inq-${i}`, company, name, role, email: `${name.split(" ")[0].toLowerCase()}@${company.replace(/^PT /, "").split(" ")[0].toLowerCase()}-logistik.co.id`,
  phone: `0812-3456-78${10 + i}`, company_type: type, shipment_volume: volume, biggest_pain: pain, status, lang: "id",
  utm_source: i % 2 ? "google" : "linkedin", utm_medium: "cpc", utm_campaign: "launch-indonesia-forwarder-2026",
  landing_page: "/solusi", referrer: "https://www.google.com/", visit_count: i + 1, click_id: `gclid:${"Cj0KCQiA".repeat(9)}`,
  created_at: ago(i), updated_at: ago(i),
}));

/** A date in the customer's own slot label, for example "Senin, 4 Januari 2027". */
const slotDate = (days) => new Date(NOW + days * DAY).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

const questionnaires = [{
  inquiry_id: "inq-0", service_types: ["Sea Freight - FCL", "Trucking - FTL", "Warehousing"], cargo_types: ["General Cargo / Box", "Reefer (Suhu Dingin)"],
  operation_scope: "both", primary_routes: "Jakarta - Surabaya - Makassar, Tanjung Priok - Singapura", fleet_size: "11-50", vendor_count: "20+",
  pain_rfq_details: "Rate vendor tersebar di WhatsApp dan spreadsheet, penawaran bisa tiga hari.", pain_dispatch_details: "", pain_tracking_details: "Customer telepon tiap hari.",
  pain_billing_details: "", desired_modules: ["commercial", "ops", "finance"], erp_system: "Accurate", custom_requirements: "",
  preferred_slots: [`${slotDate(3)} - Siang (13:30 - 15:30 WIB)`, "Senin, 13 Juli 2026 - Pagi (09:00 - 11:00 WIB)", "Kamis, 9 Juli - Pagi"], contact_notes: "Hubungi lewat WhatsApp", total_expected_users: "25", roles_involved: ["sales", "ops"],
  is_draft: false, current_step: 4, last_saved_at: ago(0), submitted_at: ago(0),
}];

const meetings = [
  { id: "meet-a1b2c3", inquiry_id: "inq-3", scheduled_time: ago(-2), meeting_url: "https://meet.google.com/abc-defg-hij", platform: "Google Meet", admin_notes: "Fokus ke penagihan dan rekonsiliasi COD.", is_invitation_sent: true, created_at: ago(1) },
];

const emailLogs = Array.from({ length: 36 }, (_, i) => ({
  id: `log-${i}`, to_address: inquiries[i % 6].email, sent_at: ago(i / 3),
  subject: ["Selamat datang di CargoGrid! Langkah berikutnya: lengkapi profil logistik perusahaan Anda", "Lead baru masuk: PT Samudra Lintas Nusantara", "Undangan meeting CargoGrid"][i % 3],
  type: ["customer_welcome", "admin_alert_new", "customer_meeting"][i % 3],
  html_body: `<table width="600" style="width:600px;font-family:Arial"><tr><td style="background:#0097b2;color:#fff;padding:24px;font-size:24px"><b>CargoGrid</b></td></tr><tr><td style="padding:24px;font-size:15px;line-height:1.6">Halo, terima kasih sudah mendaftar. Silakan lengkapi kuesioner supaya kami bisa menyiapkan demo yang sesuai dengan operasional Anda.</td></tr></table>`,
}));

const groups = ["Freight Forwarder Jakarta", "3PL", "Trucking Jawa Timur"].map((name, i) => ({
  id: `grp-${i}`, name, description: i ? null : "Forwarder yang pernah ikut demo di Jakarta.", color: "teal", created_at: ago(9), updated_at: ago(9),
}));

const contacts = Array.from({ length: 60 }, (_, i) => {
  const name = ["Budi Santoso", "Siti Rahmawati Kusumaningrum", "Agus Wijaya", null, "Dewi Lestari"][i % 5];
  return {
    id: `con-${i}`, email: i === 0 ? "budi.santoso@samudra-lintas-nusantara.co.id" : `${(name || "info").split(" ")[0].toLowerCase()}${i}@perusahaan-logistik.co.id`,
    name, company: i % 4 ? "PT Gudang Prima Sejahtera Abadi" : null, phone: "08123456789", job_role: "Ops", lang: "id",
    status: ["subscribed", "subscribed", "unsubscribed", "subscribed", "bounced"][i % 5], source: "csv", tags: i % 3 ? ["forwarder", "jakarta", "prioritas", "webinar-agustus"] : [],
    custom_fields: {}, sent_count: i, open_count: Math.floor(i / 2), click_count: 0, bounce_count: 0, notes: null, created_at: ago(i), updated_at: ago(i),
  };
});

const campaign = (i, name, status, extra = {}) => ({
  id: `cmp-${i}`, name, subject: "{{company}}, update operasional CargoGrid bulan ini", preheader: null, html: "<p>Halo</p>", from_name: "CargoGrid OS", reply_to: null, template_id: null,
  status, rate_per_hour: 25, scheduled_at: null, started_at: ago(3), completed_at: status === "sent" ? ago(1) : null, created_at: ago(i), updated_at: ago(i),
  track_opens: true, track_clicks: true, audience_all: false, audience_group_ids: [], audience_tags: [], audience_contact_ids: [],
  total_recipients: 1240, sent_count: 1100, failed_count: 4, bounced_count: 36, opened_count: 410, clicked_count: 88, unsubscribed_count: 7, complained_count: 0,
  spam_score: 2.4, spam_report: null, pending_count: 100, total_batches: 50, open_rate: 37.3, click_rate: 8, bounce_rate: 3.2, unsubscribe_rate: 0.6, total_opens: 600, total_clicks: 120, ...extra,
});
const campaigns = [
  campaign(0, "Newsletter Agustus: modul tracking multi-moda untuk freight forwarder", "sending"),
  campaign(1, "Penawaran demo 3PL", "scheduled", { scheduled_at: ago(-1), sent_count: 0, bounced_count: 0, failed_count: 0 }),
  campaign(2, "Follow-up prospek diam", "draft", { total_recipients: 0, sent_count: 0, pending_count: 0, bounced_count: 0, failed_count: 0, spam_score: null }),
  campaign(3, "Pengumuman fitur POD digital", "sent", { pending_count: 0, bounce_rate: 7.1 }),
];

const recipients = Array.from({ length: 90 }, (_, i) => ({
  id: `rec-${i}`, campaign_id: "cmp-0", contact_id: `con-${i}`, email: `penerima.dengan.alamat.panjang${i}@perusahaan-logistik.co.id`, name: i % 4 ? "Siti Rahmawati Kusumaningrum" : null,
  status: ["sent", "sent", "bounced", "queued"][i % 4], send_order: i, batch_index: Math.floor(i / 25), scheduled_for: ago(1), sent_at: ago(1), attempts: 1,
  last_error: i % 4 === 2 ? "550 5.1.1 The email account that you tried to reach does not exist. https://support.google.com/mail/?p=NoSuchUser" : null,
  open_count: i % 3, first_opened_at: ago(1), click_count: i % 2, first_clicked_at: ago(1), unsubscribed_at: null, bounced_at: null, bounce_type: null,
}));

const templates = ["Newsletter Bulanan", "Penawaran Demo"].map((name, i) => ({
  id: `tpl-${i}`, name, subject: "{{company}}, update operasional bulan ini", preheader: "", category: i ? "sales" : "newsletter", is_builtin: false, created_at: ago(5), updated_at: ago(5),
  html: `<h2 style="font-family:Arial">Halo {{first_name}},</h2><p style="font-family:Arial">Bulan ini kami merilis tiga hal yang langsung terasa di operasional harian.</p><table width="100%"><tr><td align="center">72%</td><td align="center">4 jam</td></tr></table>`,
}));

const events = Array.from({ length: 70 }, (_, i) => ({
  id: i, campaign_id: "cmp-0", type: ["sent", "open", "click", "bounce"][i % 4], user_agent: null, created_at: ago(i / 20),
  url: i % 4 === 2 ? "https://www.cargogrid.net/solusi?utm_source=newsletter&utm_medium=email&utm_campaign=agustus" : null,
  detail: i % 4 === 3 ? "550 5.1.1 The email account that you tried to reach does not exist" : null,
}));

const TABLES = {
  inquiries, questionnaires, meetings, email_logs: emailLogs, email_groups: groups, email_contacts: contacts, email_templates: templates,
  email_campaign_overview: campaigns, email_campaigns: campaigns, email_campaign_recipients: recipients, email_events: events,
  email_group_members: contacts.slice(0, 20).map((c, i) => ({ contact_id: c.id, group_id: `grp-${i % 3}` })),
  email_settings: [{ id: true, global_rate_per_hour: 25 }],
  email_suppressions: [
    { email: "alamat.yang.sangat.panjang.sekali.untuk.diuji@perusahaan-logistik-nusantara.co.id", reason: "bounce", detail: "550 5.1.1 The email account that you tried to reach does not exist", created_at: ago(3) },
    { email: "budi@firma.co.id", reason: "unsubscribe", detail: null, created_at: ago(8) },
  ],
  push_subscriptions: [{ id: "dev-1", endpoint: "https://push.example/1", device_label: "iPhone · Safari", created_at: ago(1), last_sent_at: ago(0) }],
};

const RPC = {
  is_admin: true, count_email_audience: 412, list_email_contact_tags: ["forwarder", "jakarta", "prioritas", "webinar-agustus"].map((tag) => ({ tag })),
};

const SPAM = {
  score: 3.4, verdict: "risky", checkedAt: ago(0),
  auth: { domain: "cargogrid.net", spf: { found: true }, dkim: { found: true }, dmarc: { found: false } },
  issues: [
    { id: "dmarc", severity: "warning", weight: 1.5, title: "DMARC belum dipasang", detail: "Penyedia email tidak tahu harus berbuat apa dengan email palsu atas nama domain ini.", fix: "Tambahkan record TXT _dmarc.cargogrid.net" },
    { id: "ok", severity: "pass", weight: 0, title: "Tidak ada pemendek tautan", detail: "" },
  ],
};

const API = {
  "/api/email/test-send": { configured: true, reachable: true, host: "smtp.hostinger.com", port: 465, from: "CargoGrid OS <service@cargogrid.net>" },
  "/api/email/spam-check": SPAM,
};

export async function mockAdmin(page, { signedIn = true } = {}) {
  const ref = new URL(SUPABASE).hostname.split(".")[0];
  const session = {
    access_token: "test", refresh_token: "test", token_type: "bearer", expires_in: 36000, expires_at: Math.floor(NOW / 1000) + 36000,
    user: { id: "admin-1", email: "admin@example.com", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: ago(30) },
  };
  if (signedIn) await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [`sb-${ref}-auth-token`, JSON.stringify(session)]);

  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
  await page.route(`${SUPABASE}/**`, (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const url = new URL(request.url());
    const [, kind, name] = url.pathname.match(/\/rest\/v1\/(rpc\/)?(\w+)/) || [];
    if (!name) return route.fulfill({ status: 200, headers, json: session.user });
    if (kind) {
      const args = request.postDataJSON() || {};
      const answer = name === "get_inquiry_by_id" ? inquiries.filter((row) => row.id === args.p_id)
        : name === "get_questionnaire_by_inquiry_id" ? questionnaires.filter((row) => row.inquiry_id === args.p_inquiry_id)
        : RPC[name] ?? null;
      return route.fulfill({ status: 200, headers, json: answer });
    }

    let rows = TABLES[name] || [];
    for (const [column, filter] of url.searchParams) {
      if (filter.startsWith("eq.") && rows[0] && column in rows[0]) rows = rows.filter((row) => String(row[column]) === filter.slice(3));
      if (filter.startsWith("gt.") && rows[0] && column in rows[0]) rows = rows.filter((row) => row[column] > Number(filter.slice(3)));
    }
    if (["POST", "PATCH"].includes(request.method())) {
      const body = [request.postDataJSON()].flat()[0];
      rows = [{ ...(rows[0] || {}), id: "new-1", ...body }];
    }
    const single = (request.headers().accept || "").includes("vnd.pgrst.object");
    return route.fulfill({
      status: 200, headers: { ...headers, "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` },
      ...(request.method() === "HEAD" ? {} : { json: single ? rows[0] ?? null : rows }),
    });
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: API[path] ?? { ready: true, publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" } });
  });
}
