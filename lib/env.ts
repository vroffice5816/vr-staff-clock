// NEXT_PUBLIC_* values must be referenced literally so Next.js can inline them.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const supabaseEnv = { url: url ?? '', key: key ?? '' };

/** Google sign-in shows only after its keys are added in Supabase and this is set to "true". */
export const isGoogleEnabled = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === 'true';

/** The app needs the URL, the public key, and (server only) the service-role key. */
export const isSupabaseConfigured = Boolean(
  url && key && url.startsWith('http') && process.env.SUPABASE_SERVICE_ROLE_KEY,
);
