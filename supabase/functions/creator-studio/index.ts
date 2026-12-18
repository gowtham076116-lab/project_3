// Supabase Edge Function: creator-studio
// Handles real creator applications, SHA-256 invite activation, verified creator workspace,
// product submissions, collections, campaigns, and profile updates.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient, recordAuditLog } from '../_shared/authGuard.ts';
import { sha256Hex } from '../_shared/crypto.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/creator-studio');
  return idx >= 0 ? url.pathname.slice(idx + '/creator-studio'.length) || '/' : url.pathname;
}

Deno.serve(async (req: Request) => {
  const pre = handlePreflight(req);
  if (pre) return pre;

  try {
    const service = getServiceClient();
    const ctx = await getAuthContext(req, service);
    if (!ctx) return jsonErr(req, 401, 'Authentication required.');

    const path = subpath(req);
    const method = req.method;

    // 1. POST /apply
    if (path === '/apply' && method === 'POST') {
      const body = await req.json();
      const name = String(body.name || ctx.profile.name || '').trim();
      if (!name) {
        return jsonErr(req, 400, 'Creator name is required.');
      }

      const normalizedEmail = String(ctx.email || body.email || '').trim().toLowerCase();

      // Check existing row by user_id OR lower(email) so email + user_id stay permanently linked
      const [{ data: ownByUid }, { data: ownByEmail }] = await Promise.all([
        service.from('creators').select('id, handle').eq('user_id', ctx.userId).maybeSingle(),
        normalizedEmail
          ? service.from('creators').select('id, handle').ilike('email', normalizedEmail).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const existingOwn = ownByUid || ownByEmail || null;

      let handle = existingOwn?.handle || '';
      if (!handle) {
        const rawSlug = String(body.handle || name)
          .trim()
          .toLowerCase()
          .replace(/^@+/, '')
          .replace(/[^a-z0-9._]+/g, '.')
          .replace(/^\.+|\.+$/g, '');
        const safeSlug = rawSlug.length >= 2 ? rawSlug : `creator.${ctx.userId.replace(/-/g, '').slice(0, 6)}`;
        handle = `@${safeSlug}`;

        const { data: handleOwner } = await service
          .from('creators')
          .select('id, user_id')
          .ilike('handle', handle)
          .maybeSingle();

        if (handleOwner && handleOwner.id !== existingOwn?.id && handleOwner.user_id !== ctx.userId) {
          handle = `${handle}.${ctx.userId.replace(/-/g, '').slice(0, 6)}`;
        }
      }

      const rawAvatar = String(body.avatarUrl || body.avatar || '/products/image-10.jpg').trim();
      const safeAvatar = rawAvatar && rawAvatar.length <= 200000 ? rawAvatar : '/products/image-10.jpg';

      const creatorPayload = {
        user_id: ctx.userId,
        name: name.slice(0, 120),
        handle,
        email: normalizedEmail,
        avatar_url: safeAvatar,
        speciality: String(body.speciality || '').slice(0, 160),
        location: String(body.location || '').slice(0, 120),
        bio: String(body.bio || '').slice(0, 1000),
        social_links: String(body.socialLinks || body.social || '').slice(0, 400),
        verified_email: true,
        approval_status: 'pending',
        account_status: 'active',
        invitation_status: 'not_sent',
        updated_at: new Date().toISOString(),
      };

      const { data: created, error } = existingOwn?.id
        ? await service
            .from('creators')
            .update(creatorPayload)
            .eq('id', existingOwn.id)
            .select('*')
            .single()
        : await service
            .from('creators')
            .insert(creatorPayload)
            .select('*')
            .single();

      if (error) return jsonErr(req, 400, error.message);

      // Notify customer that application is pending Admin review
      try {
        await service.from('user_notifications').insert({
          user_id: ctx.userId,
          title: 'Creator Application Submitted',
          message: 'Your creator application has been sent to the Blendsy Admin team. Your Creator Workspace will unlock once approved.',
          type: 'creator_application',
          destination: 'Home',
          is_read: false,
        });
      } catch {
        // Non-blocking notification
      }

      // Notify all Super Admins about the new Creator application
      try {
        const { data: adminRoles } = await service.from('user_roles').select('user_id').eq('role', 'super_admin');
        const adminIds = Array.from(new Set((adminRoles || []).map((r: { user_id: string }) => r.user_id).filter(Boolean)));
        if (adminIds.length > 0) {
          await service.from('user_notifications').insert(
            adminIds.map((aid) => ({
              user_id: aid,
              title: `New Creator Application — ${name.slice(0, 80)}`,
              message: `${name} (${normalizedEmail}) applied to join Blendsy Creators. Open Admin → Creators → Creator Applications to approve or reject.`,
              type: 'creator_application',
              destination: '/admin/creators',
              is_read: false,
            }))
          );
        }
      } catch {
        // Non-blocking admin notification
      }

      try {
        await service.rpc('log_user_sheet_event', { p_event_type: 'USER_UPSERT', p_user_id: ctx.userId });
      } catch {
        // Non-blocking sheet outbox log
      }
      return jsonOk(req, { creator: created, pendingApproval: true }, 201);
    }

    // 2. POST /accept-invite
    if (path === '/accept-invite' && method === 'POST') {
      const body = await req.json();
      const rawToken = String(body.inviteToken || '').trim();
      if (!rawToken) return jsonErr(req, 400, 'Invitation token is required.');

      const tokenHash = await sha256Hex(rawToken);
      const { data: creator } = await service
        .from('creators')
        .select('*')
        .ilike('email', ctx.email)
        .eq('invite_token_hash', tokenHash)
        .maybeSingle();

      if (!creator) {
        return jsonErr(req, 403, 'Invalid or mismatched creator invitation token for your signed-in email.');
      }

      await service
        .from('creators')
        .update({
          user_id: ctx.userId,
          verified_email: true,
          approval_status: 'approved',
          account_status: 'active',
          invitation_status: 'accepted',
          invite_token_hash: '',
          updated_at: new Date().toISOString(),
        })
        .eq('id', creator.id);

      await service.from('user_roles').upsert({ user_id: ctx.userId, role: 'creator' }, { onConflict: 'user_id,role' });
      await recordAuditLog(
        service,
        { userId: ctx.userId, email: ctx.email, role: 'creator' },
        'creator.invite_accepted',
        'creator',
        creator.id,
        {},
        req
      );

      return jsonOk(req, { ok: true, creatorId: creator.id });
    }

    // All workspace routes strictly require Verified Approved Creator
    if (!ctx.isVerifiedCreator || !ctx.creatorId) {
      return jsonErr(req, 403, 'Verified and approved Creator Studio access is required.');
    }

    // 3. GET /workspace
    if (path === '/workspace' && method === 'GET') {
      const url = new URL(req.url);
      const range = url.searchParams.get('range') || '30d';
      const startDateParam = (url.searchParams.get('startDate') || '').trim();
      const endDateParam = (url.searchParams.get('endDate') || '').trim();

      let sinceMs: number;
      let untilMs = Date.now();
      if (range === 'custom' && startDateParam) {
        const parsedStart = Date.parse(startDateParam);
        const parsedEnd = endDateParam ? Date.parse(`${endDateParam}T23:59:59.999Z`) : Date.now();
        sinceMs = Number.isFinite(parsedStart) ? parsedStart : Date.now() - 30 * 86400000;
        untilMs = Number.isFinite(parsedEnd) ? parsedEnd : Date.now();
      } else {
        const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
        sinceMs = Date.now() - days * 86400000;
      }
      const windowMs = Math.max(86400000, untilMs - sinceMs);
      const sinceIso = new Date(sinceMs).toISOString();
      const untilIso = new Date(untilMs).toISOString();
      const prevSinceIso = new Date(sinceMs - windowMs).toISOString();

      let eventsQuery = service
        .from('creator_analytics_events')
        .select('*')
        .eq('creator_id', ctx.creatorId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false });
      if (range === 'custom' && endDateParam) {
        eventsQuery = eventsQuery.lte('created_at', untilIso);
      }

      const [
        { data: creator },
        { data: submissions },
        { data: liveProducts },
        { data: collections },
        { data: campaigns },
        { data: commissions },
        { data: events },
        { data: prevEvents },
        { data: notifications },
        { data: creatorMessages },
      ] = await Promise.all([
        service.from('creators').select('*').eq('id', ctx.creatorId).single(),
        service
          .from('creator_product_submissions')
          .select('*, product_approval_history(*)')
          .eq('creator_id', ctx.creatorId)
          .order('updated_at', { ascending: false }),
        service.from('products').select('*').eq('creator_id', ctx.creatorId).order('created_at', { ascending: false }),
        service.from('creator_collections').select('*').eq('creator_id', ctx.creatorId).order('created_at', { ascending: false }),
        service.from('creator_campaigns').select('*').eq('creator_id', ctx.creatorId).order('created_at', { ascending: false }),
        service.from('creator_commissions').select('*').eq('creator_id', ctx.creatorId).order('created_at', { ascending: false }),
        eventsQuery,
        service
          .from('creator_analytics_events')
          .select('event_type, visitor_id, revenue')
          .eq('creator_id', ctx.creatorId)
          .gte('created_at', prevSinceIso)
          .lt('created_at', sinceIso),
        service
          .from('user_notifications')
          .select('*')
          .eq('user_id', ctx.userId)
          .order('created_at', { ascending: false })
          .limit(50),
        service
          .from('creator_messages')
          .select('*')
          .eq('creator_id', ctx.creatorId)
          .order('created_at', { ascending: false })
          .limit(40),
      ]);

      const publishedProductIds = Array.from(
        new Set([
          ...(liveProducts || []).map((p: { id: number }) => p.id),
          ...(submissions || [])
            .map((s: { published_product_id?: number | null }) => s.published_product_id)
            .filter((id: number | null | undefined): id is number => Boolean(id)),
        ])
      );

      let productReviews: Record<string, unknown>[] = [];
      if (publishedProductIds.length > 0) {
        const { data: revRows } = await service
          .from('product_reviews')
          .select('*')
          .in('product_id', publishedProductIds)
          .order('created_at', { ascending: false })
          .limit(50);
        productReviews = revRows || [];
      }

      const views = (events || []).filter((e: { event_type: string }) => e.event_type === 'view').length;
      const clicks = (events || []).filter((e: { event_type: string }) => e.event_type === 'click').length;
      const addToCart = (events || []).filter((e: { event_type: string }) => e.event_type === 'add_to_cart').length;
      const purchases = (events || []).filter((e: { event_type: string }) => e.event_type === 'purchase').length;
      const totalRevenue = (commissions || []).reduce((s: number, c: { gross_amount: number }) => s + Number(c.gross_amount || 0), 0);
      const totalCommission = (commissions || []).reduce(
        (s: number, c: { commission_amount: number }) => s + Number(c.commission_amount || 0),
        0
      );

      const mappedCreator = creator ? { ...creator, avatar: creator.avatar_url || '/products/image-10.jpg' } : null;
      const mappedSubs = (submissions || []).map((s: Record<string, unknown>) => ({
        ...s,
        creatorName: s.creator_name,
        suggestedPrice: Number(s.suggested_price || 0),
        approvedPrice: s.approved_price != null ? Number(s.approved_price) : null,
        publishedProductId: s.published_product_id || null,
        adminFeedback: s.admin_feedback || '',
        rejectionReason: s.rejection_reason || '',
        recipeSuggestions: Array.isArray(s.recipe_suggestions) ? s.recipe_suggestions : [],
        benefits: Array.isArray(s.benefits) ? s.benefits : [],
        ingredients: Array.isArray(s.ingredients) ? s.ingredients : [],
        variants: Array.isArray(s.variants) ? s.variants : [],
        images: Array.isArray(s.images) ? s.images : [],
        creatorNotes: s.creator_notes || '',
        videoUrl: s.video_url || '',
        history: Array.isArray(s.product_approval_history) ? s.product_approval_history : [],
      }));

      const recentActivities = mappedSubs
        .flatMap((s: Record<string, unknown>) =>
          ((s.history as Record<string, unknown>[]) || []).map((h) => ({
            ...h,
            product_name: s.name,
          }))
        )
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 12);

      const pendingPayouts = (commissions || [])
        .filter((c: { payout_status?: string }) => c.payout_status !== 'Paid')
        .reduce((s: number, c: { commission_amount: number }) => s + Number(c.commission_amount || 0), 0);
      const completedPayouts = (commissions || [])
        .filter((c: { payout_status?: string }) => c.payout_status === 'Paid')
        .reduce((s: number, c: { commission_amount: number }) => s + Number(c.commission_amount || 0), 0);
      const conversionRate = views > 0 ? Number(((purchases / views) * 100).toFixed(2)) : 0;

      // Build per-product reach & response metrics across all creator products (published + submitted)
      const productStats = mappedSubs.map((s: Record<string, unknown>) => {
        const pid = s.publishedProductId ? Number(s.publishedProductId) : null;
        const pEvents = pid
          ? (events || []).filter((e: { product_id?: number }) => Number(e.product_id) === pid)
          : [];
        const pViews = pEvents.filter((e: { event_type: string }) => e.event_type === 'view').length;
        const pClicks = pEvents.filter((e: { event_type: string }) => e.event_type === 'click').length;
        const pCarts = pEvents.filter((e: { event_type: string }) => e.event_type === 'add_to_cart').length;
        const pPurchases = pEvents.filter((e: { event_type: string }) => e.event_type === 'purchase').length;
        const pComm = pid
          ? (commissions || []).filter((c: { product_id?: number }) => Number(c.product_id) === pid)
          : [];
        const pSales = Math.max(pPurchases, pComm.length);
        const pRevenue = pComm.reduce((sum: number, c: { gross_amount: number }) => sum + Number(c.gross_amount || 0), 0);
        const pRevs = pid
          ? productReviews.filter((r: Record<string, unknown>) => Number(r.product_id) === pid)
          : [];
        const avgRating = pRevs.length
          ? Number(
              (
                pRevs.reduce((sum: number, r: Record<string, unknown>) => sum + Number(r.rating || 0), 0) /
                pRevs.length
              ).toFixed(1)
            )
          : null;
        return {
          productId: pid || `sub-${s.id}`,
          submissionId: s.id,
          name: s.name,
          status: s.status,
          category: s.category,
          views: pViews,
          clicks: pClicks,
          addToCarts: pCarts,
          sales: pSales,
          purchases: pSales,
          revenue: Number(pRevenue.toFixed(2)),
          conversionRate: pViews > 0 ? Number(((pSales / pViews) * 100).toFixed(2)) : 0,
          reviewCount: pRevs.length,
          avgRating,
        };
      });

      const productNameById = new Map<number, string>();
      for (const p of liveProducts || []) {
        productNameById.set(Number(p.id), String(p.name || ''));
      }
      for (const s of mappedSubs) {
        if (s.publishedProductId) productNameById.set(Number(s.publishedProductId), String(s.name || ''));
      }

      const mappedReviews = productReviews.map((r: Record<string, unknown>) => ({
        id: r.id,
        productId: r.product_id,
        productName: productNameById.get(Number(r.product_id)) || `Product #${r.product_id}`,
        reviewerName: r.customer_name || r.reviewer_name || 'Blendsy Customer',
        rating: Number(r.rating || 5),
        comment: r.comment || '',
        createdAt: r.created_at,
      }));

      const mappedMessages = (creatorMessages || []).map((m: Record<string, unknown>) => ({
        id: m.id,
        senderName: m.sender_name || 'Customer',
        senderEmail: m.sender_email || '',
        message: m.message || '',
        createdAt: m.created_at,
      }));

      const mappedNotifications = (notifications || []).map((n: Record<string, unknown>) => ({
        ...n,
        message: n.description || n.message || '',
        description: n.description || n.message || '',
      }));

      const prevViews = (prevEvents || []).filter((e: { event_type: string }) => e.event_type === 'view').length;
      const pctDelta = (cur: number, prev: number) =>
        prev > 0 ? Math.round(((cur - prev) / prev) * 100) : cur > 0 ? 100 : 0;

      const uniqueVisitorSet = new Set(
        (events || [])
          .map((e: { visitor_id?: string; user_id?: string; id?: number }) => e.visitor_id || e.user_id || `ev-${e.id}`)
      );
      const uniqueVisitors = uniqueVisitorSet.size || views;

      const funnel = [
        { stage: 'Product Views', count: views },
        { stage: 'Product Clicks', count: clicks },
        { stage: 'Add to Cart', count: addToCart },
        { stage: 'Completed Purchases', count: Math.max(purchases, (commissions || []).length) },
      ];

      const insights: { title: string; detail: string }[] = [];
      if (mappedSubs.length === 0) {
        insights.push({
          title: 'Launch your first signature blend',
          detail: 'Add a product from Add Product and submit it to Admin to start generating storefront views and commissions.',
        });
      } else {
        const liveCount = mappedSubs.filter((s) => ['Published', 'Approved'].includes(String(s.status))).length;
        if (liveCount === 0) {
          insights.push({
            title: 'Submit drafts for Admin approval',
            detail: `You have ${mappedSubs.length} blend(s) in your workspace. Submit them from Product Submissions to go live in the storefront.`,
          });
        }
        if (views > 0 && addToCart === 0) {
          insights.push({
            title: 'Boost add-to-cart conversion',
            detail: `Your products received ${views} view(s) in this period. Add recipe pairings and pack variants to convert browsers into buyers.`,
          });
        } else if (views > 0 && conversionRate > 0) {
          insights.push({
            title: `Strong conversion rate (${conversionRate}%)`,
            detail: `${views} views generated ${Math.max(purchases, (commissions || []).length)} order(s) and ₹${Number(totalRevenue.toFixed(0)).toLocaleString('en-IN')} in gross sales.`,
          });
        }
        if ((collections || []).length === 0) {
          insights.push({
            title: 'Group blends into a Curated Collection',
            detail: 'Curated seasonal collections help shoppers discover multiple spice blends in one visit.',
          });
        }
        if ((campaigns || []).length === 0) {
          insights.push({
            title: 'Launch a Creator Campaign code',
            detail: 'Share a promo code in Creator Campaigns to drive repeat traffic from social media and recipes.',
          });
        }
      }
      if (insights.length === 0) {
        insights.push({
          title: 'Workspace is healthy & active',
          detail: 'Keep tracking views, customer reviews, and campaign conversions across your live blends.',
        });
      }

      return jsonOk(req, {
        creator: mappedCreator,
        submissions: mappedSubs,
        liveProducts: liveProducts || [],
        collections: collections || [],
        campaigns: campaigns || [],
        commissions: commissions || [],
        notifications: mappedNotifications,
        recentActivities,
        userResponses: {
          reviews: mappedReviews,
          messages: mappedMessages,
          totalResponses: mappedReviews.length + mappedMessages.length,
          avgRating: mappedReviews.length
            ? Number(
                (
                  mappedReviews.reduce((sum: number, r: { rating: number }) => sum + r.rating, 0) /
                  mappedReviews.length
                ).toFixed(1)
              )
            : null,
        },
        analytics: {
          range,
          views,
          clicks,
          addToCart,
          purchases: Math.max(purchases, (commissions || []).length),
          conversionRate,
          totalRevenue: Number(totalRevenue.toFixed(2)),
          totalCommission: Number(totalCommission.toFixed(2)),
          overview: {
            views,
            uniqueVisitors,
            returningVisitors: Math.max(0, views - uniqueVisitors),
            clicks,
            addToCarts: addToCart,
            purchases: Math.max(purchases, (commissions || []).length),
            conversionRate,
            revenue: Number(totalRevenue.toFixed(2)),
            engagementTotal: views + clicks + addToCart,
            growth: {
              viewsPct: pctDelta(views, prevViews),
              visitorsPct: pctDelta(uniqueVisitors, prevViews),
              revenuePct: totalRevenue > 0 ? 100 : 0,
            },
          },
          funnel,
          insights,
          commissions: {
            totalEarned: Number(totalCommission.toFixed(2)),
            pendingPayouts: Number(pendingPayouts.toFixed(2)),
            completedPayouts: Number(completedPayouts.toFixed(2)),
            commissionRate: Number(creator?.commission_rate ?? 10),
            records: commissions || [],
          },
          products: productStats,
          events: events || [],
        },
      });
    }

    // 4. POST /products & PATCH /products/:id
    if (path === '/products' && method === 'POST') {
      const body = await req.json();
      const status = body.submitForApproval ? 'Submitted' : 'Draft';
      const payload = {
        creator_id: ctx.creatorId,
        creator_user_id: ctx.userId,
        creator_name: String(ctx.profile.name || ctx.email),
        creator_email: ctx.email,
        status,
        name: String(body.name || '').trim().slice(0, 160),
        description: String(body.description || '').slice(0, 2000),
        category: String(body.category || 'Regional & Traditional'),
        ingredients: Array.isArray(body.ingredients) ? body.ingredients : [],
        images: Array.isArray(body.images) ? body.images : [],
        video_url: String(body.videoUrl || ''),
        variants: Array.isArray(body.variants) ? body.variants : [],
        suggested_price: Math.max(0, Number(body.suggestedPrice || 0)),
        benefits: Array.isArray(body.benefits) ? body.benefits : [],
        recipe_suggestions: Array.isArray(body.recipeSuggestions) ? body.recipeSuggestions : [],
        usp: String(body.usp || ''),
        creator_notes: String(body.creatorNotes || ''),
        original_snapshot: body,
      };
      if (!payload.name) return jsonErr(req, 400, 'Product name is required.');

      const { data: sub, error } = await service.from('creator_product_submissions').insert(payload).select('*').single();
      if (error) return jsonErr(req, 400, error.message);

      await service.from('product_approval_history').insert({
        submission_id: sub.id,
        from_status: '',
        to_status: status,
        actor_type: 'creator',
        actor_email: ctx.email,
        comment: status === 'Submitted' ? 'Submitted for review' : 'Saved as draft',
      });

      if (status === 'Submitted') {
        await service.from('user_notifications').insert({
          user_id: ctx.userId,
          title: `Product Submitted — ${payload.name}`.slice(0, 160),
          description: `Your spice blend "${payload.name}" was sent to Blendsy Admin for review and approval.`.slice(0, 500),
          type: 'creator_submission',
          destination: 'Product Submissions',
          is_read: false,
        });
      }

      return jsonOk(req, { submission: sub }, 201);
    }

    const prodPatch = path.match(/^\/products\/(\d+)$/);
    if (prodPatch && method === 'PATCH') {
      const subId = Number(prodPatch[1]);
      const body = await req.json();
      const { data: existing } = await service
        .from('creator_product_submissions')
        .select('*')
        .eq('id', subId)
        .eq('creator_id', ctx.creatorId)
        .maybeSingle();

      if (!existing) return jsonErr(req, 404, 'Submission not found.');
      if (!['Draft', 'Changes Requested'].includes(existing.status)) {
        return jsonErr(req, 409, `Submissions in '${existing.status}' status cannot be edited.`);
      }

      const nextStatus = body.submitForApproval ? 'Submitted' : existing.status;
      const { data: updated, error } = await service
        .from('creator_product_submissions')
        .update({
          name: body.name ? String(body.name).trim().slice(0, 160) : existing.name,
          description: body.description !== undefined ? String(body.description) : existing.description,
          category: body.category || existing.category,
          ingredients: Array.isArray(body.ingredients) ? body.ingredients : existing.ingredients,
          images: Array.isArray(body.images) ? body.images : existing.images,
          video_url: body.videoUrl !== undefined ? String(body.videoUrl) : existing.video_url,
          variants: Array.isArray(body.variants) ? body.variants : existing.variants,
          suggested_price: body.suggestedPrice !== undefined ? Number(body.suggestedPrice) : existing.suggested_price,
          benefits: Array.isArray(body.benefits) ? body.benefits : existing.benefits,
          recipe_suggestions: Array.isArray(body.recipeSuggestions) ? body.recipeSuggestions : existing.recipe_suggestions,
          usp: body.usp !== undefined ? String(body.usp) : existing.usp,
          creator_notes: body.creatorNotes !== undefined ? String(body.creatorNotes) : existing.creator_notes,
          status: nextStatus,
          revised_snapshot: body,
          updated_at: new Date().toISOString(),
        })
        .eq('id', subId)
        .select('*')
        .single();

      if (error) return jsonErr(req, 400, error.message);

      if (nextStatus !== existing.status) {
        await service.from('product_approval_history').insert({
          submission_id: subId,
          from_status: existing.status,
          to_status: nextStatus,
          actor_type: 'creator',
          actor_email: ctx.email,
          comment: nextStatus === 'Submitted' ? 'Submitted to Admin for approval' : 'Updated draft',
        });
        if (nextStatus === 'Submitted') {
          await service.from('user_notifications').insert({
            user_id: ctx.userId,
            title: `Product Submitted — ${updated.name}`.slice(0, 160),
            description: `Your spice blend "${updated.name}" was sent to Blendsy Admin for review and approval.`.slice(0, 500),
            type: 'creator_submission',
            destination: 'Product Submissions',
            is_read: false,
          });
        }
      }

      return jsonOk(req, { submission: updated });
    }

    // 5. Collections, Campaigns & Creator Profile
    if (path === '/collections' && method === 'POST') {
      const body = await req.json();
      const { data, error } = await service
        .from('creator_collections')
        .insert({
          creator_id: ctx.creatorId,
          title: String(body.title || '').trim().slice(0, 120),
          description: String(body.description || '').slice(0, 600),
          product_ids: Array.isArray(body.productIds) ? body.productIds : [],
        })
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      await service.from('user_notifications').insert({
        user_id: ctx.userId,
        title: `Collection Created — ${data.title}`.slice(0, 160),
        description: `Your curated Creator Collection "${data.title}" is now saved in your Creator Studio.`.slice(0, 500),
        type: 'creator',
        destination: 'Creator Collections',
        is_read: false,
      });
      return jsonOk(req, { collection: data }, 201);
    }

    const colDel = path.match(/^\/collections\/(\d+)$/);
    if (colDel && method === 'DELETE') {
      await service.from('creator_collections').delete().eq('id', Number(colDel[1])).eq('creator_id', ctx.creatorId);
      return jsonOk(req, { ok: true });
    }

    if (path === '/campaigns' && method === 'POST') {
      const body = await req.json();
      const title = String(body.title || '').trim().slice(0, 140);
      if (!title) return jsonErr(req, 400, 'Campaign title is required.');
      const discountCode = String(body.discountCode || '').trim().toUpperCase().slice(0, 32);
      const startsAt = body.startsAt && String(body.startsAt).trim() ? String(body.startsAt).trim() : null;
      const endsAt = body.endsAt && String(body.endsAt).trim() ? String(body.endsAt).trim() : null;
      const { data, error } = await service
        .from('creator_campaigns')
        .insert({
          creator_id: ctx.creatorId,
          title,
          campaign_type: String(body.campaignType || 'Seasonal Drop'),
          discount_code: discountCode,
          status: 'Active',
          starts_at: startsAt,
          ends_at: endsAt,
        })
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      await service.from('user_notifications').insert({
        user_id: ctx.userId,
        title: `Campaign Live — ${data.title}`.slice(0, 160),
        description: `${data.campaign_type}${discountCode ? ` · Promo code: ${discountCode}` : ''} is now active in Creator Campaigns.`.slice(0, 500),
        type: 'offer',
        destination: 'Creator Campaigns',
        is_read: false,
      });
      return jsonOk(req, { campaign: data }, 201);
    }

    const campPatch = path.match(/^\/campaigns\/(\d+)$/);
    if (campPatch && method === 'PATCH') {
      const body = await req.json();
      const nextStatus = body.status === 'Paused' ? 'Paused' : 'Active';
      const { data, error } = await service
        .from('creator_campaigns')
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq('id', Number(campPatch[1]))
        .eq('creator_id', ctx.creatorId)
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { campaign: data });
    }

    if (campPatch && method === 'DELETE') {
      await service.from('creator_campaigns').delete().eq('id', Number(campPatch[1])).eq('creator_id', ctx.creatorId);
      return jsonOk(req, { ok: true });
    }

    if (path === '/notifications/read' && method === 'POST') {
      const body = await req.json().catch(() => ({}));
      if (body.id) {
        await service
          .from('user_notifications')
          .update({ is_read: true })
          .eq('id', String(body.id))
          .eq('user_id', ctx.userId);
      } else {
        await service
          .from('user_notifications')
          .update({ is_read: true })
          .eq('user_id', ctx.userId)
          .eq('is_read', false);
      }
      return jsonOk(req, { ok: true });
    }

    if (path === '/profile' && method === 'PATCH') {
      const body = await req.json();
      const avatarVal = body.avatarUrl !== undefined ? body.avatarUrl : body.avatar;
      const { data, error } = await service
        .from('creators')
        .update({
          name: body.name ? String(body.name).trim().slice(0, 120) : undefined,
          bio: body.bio !== undefined ? String(body.bio).slice(0, 1000) : undefined,
          speciality: body.speciality !== undefined ? String(body.speciality).slice(0, 160) : undefined,
          location: body.location !== undefined ? String(body.location).slice(0, 120) : undefined,
          social_links: body.socialLinks !== undefined ? String(body.socialLinks).slice(0, 400) : undefined,
          avatar_url: avatarVal !== undefined ? String(avatarVal).slice(0, 400) : undefined,
          updated_at: new Date().toISOString(),
        })
        .eq('id', ctx.creatorId)
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { creator: { ...data, avatar: data.avatar_url || '/products/image-10.jpg' } });
    }

    return jsonErr(req, 404, `Unknown creator-studio route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
