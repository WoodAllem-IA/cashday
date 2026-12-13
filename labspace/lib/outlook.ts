const TENANT = process.env.AZURE_TENANT_ID;
const CLIENT_ID = process.env.AZURE_CLIENT_ID;
const CLIENT_SECRET = process.env.AZURE_CLIENT_SECRET;
const CALENDAR_ID = process.env.OUTLOOK_CALENDAR_ID ?? "primary";

async function getToken(): Promise<string | null> {
  if (!TENANT || !CLIENT_ID || !CLIENT_SECRET) return null;
  const res = await fetch(
    `https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        scope: "https://graph.microsoft.com/.default",
      }),
    }
  );
  const data = await res.json();
  return data.access_token ?? null;
}

export async function createOutlookEvent(opts: {
  subject: string;
  start: Date;
  end: Date;
  body: string;
  organizerEmail: string;
}) {
  const token = await getToken();
  if (!token) return null;

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/users/${opts.organizerEmail}/calendars/${CALENDAR_ID}/events`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subject: opts.subject,
        body: { contentType: "text", content: opts.body },
        start: { dateTime: opts.start.toISOString(), timeZone: "America/Sao_Paulo" },
        end: { dateTime: opts.end.toISOString(), timeZone: "America/Sao_Paulo" },
      }),
    }
  );
  return res.ok ? await res.json() : null;
}

export async function getOutlookBusy(
  userEmail: string,
  start: Date,
  end: Date
): Promise<{ start: string; end: string }[]> {
  const token = await getToken();
  if (!token) return [];

  const res = await fetch("https://graph.microsoft.com/v1.0/me/calendar/getSchedule", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      schedules: [userEmail],
      startTime: { dateTime: start.toISOString(), timeZone: "UTC" },
      endTime: { dateTime: end.toISOString(), timeZone: "UTC" },
      availabilityViewInterval: 30,
    }),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data.value?.[0]?.scheduleItems ?? [];
}
