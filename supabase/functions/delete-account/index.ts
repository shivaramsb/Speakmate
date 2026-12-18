// Supabase Edge Function: permanently deletes the signed-in user's account.
// Request: POST (no body). supabase.functions.invoke sends the user's login token.
// Deleting the login cascades to their profile, matches, blocks and queue entry
// (see migrations). Reports they filed or received are kept without the user link.
import { withSupabase } from 'npm:@supabase/server@1';

export default {
  fetch: withSupabase({ auth: 'user' }, async (_req, ctx) => {
    const userId: string | undefined = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!userId) {
      return Response.json({ error: 'Not signed in' }, { status: 401 });
    }

    // Admin client: deleting a login needs the secret key, which never leaves the server.
    const { error } = await ctx.supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) {
      console.error('deleteUser failed', error);
      return Response.json({ error: 'Could not delete the account. Please try again.' }, { status: 500 });
    }

    return Response.json({ deleted: true });
  }),
};
