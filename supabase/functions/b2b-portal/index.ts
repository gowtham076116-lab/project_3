// Supabase Edge Function: b2b-portal
// Strictly authenticated & B2B-scoped endpoints for wholesale pricing (KYC-gated),
// RFQs/samples/private-label/manufacturing/partner/export requests, counteroffers (never self-approved),
// quote acceptance into atomic server orders, and business profile management.
import { handlePreflight, jsonErr, jsonOk } from '../_shared/cors.ts';
import { getAuthContext, getServiceClient } from '../_shared/authGuard.ts';

function subpath(req: Request): string {
  const url = new URL(req.url);
  const idx = url.pathname.indexOf('/b2b-portal');
  return idx >= 0 ? url.pathname.slice(idx + '/b2b-portal'.length) || '/' : url.pathname;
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

    // 1. GET /pricing — Approved B2B KYC ONLY
    if (path === '/pricing' && method === 'GET') {
      if (!ctx.isApprovedB2B && !ctx.isStaff) {
        return jsonErr(req, 403, 'B2B KYC verification must be approved before accessing wholesale pricing.');
      }

      const { data: products } = await service
        .from('products')
        .select('id, sku, name, kind, origin, grade, moisture_spec, primary_image_url, wholesale_price, moq_kg, tier25_price, tier50_price')
        .eq('published', true)
        .eq('archived', false)
        .order('id', { ascending: true });

      return jsonOk(req, {
        kycApproved: true,
        products: (products || []).map((p: Record<string, unknown>) => ({
          ...p,
          image: p.primary_image_url,
          tier25Price: p.tier25_price ?? Math.round(Number(p.wholesale_price) * 0.92),
          tier50Price: p.tier50_price ?? Math.round(Number(p.wholesale_price) * 0.85),
        })),
      });
    }

    // 2. GET /profile & PATCH /profile — Business profile, R2 KYC docs & procurement team
    if (path === '/profile' && method === 'GET') {
      const { data: business } = await service
        .from('b2b_businesses')
        .select('*')
        .eq('owner_user_id', ctx.userId)
        .maybeSingle();
      return jsonOk(req, { business: business || null });
    }

    if (path === '/profile' && method === 'PATCH') {
      const body = await req.json();
      const { data: existing } = await service
        .from('b2b_businesses')
        .select('id, company_name')
        .eq('owner_user_id', ctx.userId)
        .maybeSingle();

      const safeFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
      const companyName = String(body.companyName ?? body.name ?? existing?.company_name ?? ctx.profile.name ?? 'Blendsy Business').trim().slice(0, 160);
      safeFields.company_name = companyName || 'Blendsy Business';
      if (typeof (body.businessType ?? body.type) === 'string') {
        safeFields.business_type = String(body.businessType ?? body.type).trim().slice(0, 80);
      }
      if (typeof (body.contactName ?? body.contact) === 'string') {
        safeFields.contact_name = String(body.contactName ?? body.contact).trim().slice(0, 120);
      }
      if (typeof body.email === 'string' && body.email.trim()) {
        safeFields.email = body.email.trim().toLowerCase().slice(0, 160);
      } else if (!existing) {
        safeFields.email = ctx.email;
      }
      if (typeof body.phone === 'string') safeFields.phone = body.phone.trim().slice(0, 30);
      if (typeof body.gstin === 'string') safeFields.gstin = body.gstin.trim().toUpperCase().slice(0, 20);
      if (typeof body.fssai === 'string') safeFields.fssai = body.fssai.trim().slice(0, 30);
      if (typeof body.address === 'string') safeFields.address = body.address.trim().slice(0, 400);
      if (Array.isArray(body.docs)) safeFields.docs = body.docs;
      if (Array.isArray(body.teamMembers ?? body.team)) safeFields.team_members = body.teamMembers ?? body.team;

      const { data: updated, error } = existing?.id
        ? await service
            .from('b2b_businesses')
            .update(safeFields)
            .eq('id', existing.id)
            .select('*')
            .single()
        : await service
            .from('b2b_businesses')
            .insert({
              owner_user_id: ctx.userId,
              kyc_status: 'pending',
              ...safeFields,
            })
            .select('*')
            .single();

      if (error) return jsonErr(req, 400, error.message);
      await service.from('user_roles').upsert({ user_id: ctx.userId, role: 'b2b' }, { onConflict: 'user_id,role' });
      await service.from('profiles').update({ business_id: updated.id }).eq('id', ctx.userId);
      return jsonOk(req, { business: updated });
    }

    // 3. GET /requests & POST /requests
    if (path === '/requests' && method === 'GET') {
      const { data: requests } = await service
        .from('b2b_requests')
        .select('*')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false })
        .limit(100);
      return jsonOk(req, { requests: requests || [] });
    }

    if (path === '/requests' && method === 'POST') {
      const body = await req.json();
      const allowedTypes = new Set([
        'rfq',
        'sample',
        'private_label',
        'custom_manufacturing',
        'partner_intro',
        'export_partnership',
        'bulk_draft',
        'recurring_schedule',
        'inventory_plan',
      ]);
      const requestType = String(body.requestType || 'rfq').trim().toLowerCase();
      if (!allowedTypes.has(requestType)) {
        return jsonErr(req, 400, `Unsupported B2B request type '${requestType}'.`);
      }

      const id = `B2B-${Date.now().toString(36).toUpperCase()}`;
      const { data: biz } = await service
        .from('b2b_businesses')
        .select('id, company_name')
        .eq('owner_user_id', ctx.userId)
        .maybeSingle();

      const { data: created, error } = await service
        .from('b2b_requests')
        .insert({
          id,
          business_id: biz?.id || null,
          user_id: ctx.userId,
          request_type: requestType,
          business_name: biz?.company_name || String(body.businessName || ''),
          contact_email: ctx.email,
          title: String(body.title || `${requestType.toUpperCase()} Request`).slice(0, 200),
          payload: body.payload && typeof body.payload === 'object' ? body.payload : {},
          shipping_destination: String(body.shippingDestination || '').slice(0, 200),
          status: 'Pending',
          pipeline_stage: 'New enquiry',
        })
        .select('*')
        .single();

      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { request: created }, 201);
    }

    const reqDelMatch = path.match(/^\/requests\/([^/]+)$/);
    if (reqDelMatch && method === 'PATCH') {
      const reqId = decodeURIComponent(reqDelMatch[1]);
      const body = await req.json();
      const { data: existing } = await service
        .from('b2b_requests')
        .select('*')
        .eq('id', reqId)
        .eq('user_id', ctx.userId)
        .maybeSingle();
      if (!existing) return jsonErr(req, 404, 'B2B request not found.');
      const nextPayload = {
        ...(existing.payload && typeof existing.payload === 'object' ? existing.payload : {}),
        ...(body.payload && typeof body.payload === 'object' ? body.payload : {}),
        ...(body.feedback !== undefined ? { feedback: String(body.feedback).slice(0, 600) } : {}),
        ...(body.autoReorder !== undefined ? { autoReorder: Boolean(body.autoReorder) } : {}),
        ...(body.buyerAccepted !== undefined ? { buyerAccepted: Boolean(body.buyerAccepted) } : {}),
        ...(body.acceptedAt !== undefined ? { acceptedAt: String(body.acceptedAt).slice(0, 60) } : {}),
        ...(body.simulatedStage !== undefined ? { simulatedStage: String(body.simulatedStage).slice(0, 60) } : {}),
        ...(body.stageIdx !== undefined ? { stageIdx: Math.max(0, Math.min(3, Number(body.stageIdx) || 0)) } : {}),
      };
      const { data: updated, error } = await service
        .from('b2b_requests')
        .update({ payload: nextPayload, updated_at: new Date().toISOString() })
        .eq('id', reqId)
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { request: updated });
    }

    // 3a. GET & PUT /inventory-plan — Persists buyer B2B warehouse planning & stock audit log
    if (path === '/inventory-plan' && method === 'GET') {
      const planId = `B2B-INV-${ctx.userId.slice(0, 8).toUpperCase()}`;
      const { data: plan } = await service
        .from('b2b_requests')
        .select('*')
        .eq('id', planId)
        .eq('user_id', ctx.userId)
        .maybeSingle();
      return jsonOk(req, {
        inventory: Array.isArray(plan?.payload?.inventory) ? plan.payload.inventory : [],
        history: Array.isArray(plan?.payload?.history) ? plan.payload.history : [],
      });
    }

    if (path === '/inventory-plan' && method === 'PUT') {
      const body = await req.json();
      const planId = `B2B-INV-${ctx.userId.slice(0, 8).toUpperCase()}`;
      const inventory = Array.isArray(body.inventory) ? body.inventory.slice(0, 200) : [];
      const history = Array.isArray(body.history) ? body.history.slice(0, 30) : [];
      const { data: biz } = await service
        .from('b2b_businesses')
        .select('id, company_name')
        .eq('owner_user_id', ctx.userId)
        .maybeSingle();
      const { error } = await service
        .from('b2b_requests')
        .upsert(
          {
            id: planId,
            business_id: biz?.id || null,
            user_id: ctx.userId,
            request_type: 'inventory_plan',
            business_name: biz?.company_name || String(ctx.profile.name || 'B2B Buyer'),
            contact_email: ctx.email,
            title: 'B2B Inventory Planning Workspace',
            payload: { inventory, history },
            status: 'Pending',
            pipeline_stage: 'Workspace',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { ok: true, inventory, history });
    }

    if (reqDelMatch && method === 'DELETE') {
      const reqId = decodeURIComponent(reqDelMatch[1]);
      await service.from('b2b_requests').delete().eq('id', reqId).eq('user_id', ctx.userId);
      return jsonOk(req, { ok: true, id: reqId });
    }

    // 3b. Formulations / Custom Blends CRUD (persisted in public.custom_blends, strictly owner-scoped)
    if (path === '/formulations' && method === 'GET') {
      const { data: blends, error } = await service
        .from('custom_blends')
        .select('*')
        .eq('user_id', ctx.userId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { formulations: blends || [] });
    }

    if (path === '/formulations' && method === 'POST') {
      const body = await req.json();
      const name = String(body.name || body.blend_name || '').trim().slice(0, 140);
      if (!name) return jsonErr(req, 400, 'Formulation name is required.');
      const totalGrams = Math.min(10000, Math.max(25, Number(body.totalGrams ?? body.total_grams ?? 100)));
      const serverPrice = Number((149 + Math.max(0, (totalGrams - 50) * 0.6)).toFixed(2));
      const composition = Array.isArray(body.ingredients)
        ? body.ingredients
        : Array.isArray(body.composition)
          ? body.composition
          : [];
      const { data: created, error } = await service
        .from('custom_blends')
        .insert({
          user_id: ctx.userId,
          blend_name: name,
          owner_type: body.ownerType === 'b2b' ? 'b2b' : 'customer',
          owner_name: String(ctx.profile.name || ctx.email || 'Blendsy Buyer'),
          package_name: String(body.packageName || body.package_name || 'Commercial Batch Pouch').slice(0, 120),
          total_grams: totalGrams,
          calculated_price: serverPrice,
          composition,
          approval_status: 'draft',
          production_status: String(body.status || 'Draft').slice(0, 60),
        })
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { formulation: created }, 201);
    }

    const formPatch = path.match(/^\/formulations\/([^/]+)$/);
    if (formPatch && method === 'PATCH') {
      const fid = decodeURIComponent(formPatch[1]);
      const body = await req.json();
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.name === 'string' && body.name.trim()) updates.blend_name = body.name.trim().slice(0, 140);
      if (typeof body.status === 'string' && body.status.trim()) updates.production_status = body.status.trim().slice(0, 60);
      if (Array.isArray(body.ingredients)) updates.composition = body.ingredients;
      if (body.totalGrams !== undefined) {
        const g = Math.min(10000, Math.max(25, Number(body.totalGrams) || 100));
        updates.total_grams = g;
        updates.calculated_price = Number((149 + Math.max(0, (g - 50) * 0.6)).toFixed(2));
      }
      const { data: updated, error } = await service
        .from('custom_blends')
        .update(updates)
        .eq('id', fid)
        .eq('user_id', ctx.userId)
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { formulation: updated });
    }

    if (formPatch && method === 'DELETE') {
      const fid = decodeURIComponent(formPatch[1]);
      await service.from('custom_blends').delete().eq('id', fid).eq('user_id', ctx.userId);
      return jsonOk(req, { ok: true, id: fid });
    }

    // 3c. GET /batches — Live quality & traceability batch lots + COA documents
    if (path === '/batches' && method === 'GET') {
      const { data: batches, error } = await service
        .from('inventory_batches')
        .select('id, batch_code, lot_number, product_id, product_name, supplier, origin, grade, received_date, expiry_date, quality_status, moisture_result, volatile_oil, aflatoxin, micro_status, coa_url, coa_filename, created_at, products(name, origin, kind)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { batches: batches || [] });
    }

    // 3d. B2B Support Tickets (public.support_tickets, source = 'B2B', owner-scoped)
    if (path === '/tickets' && method === 'GET') {
      const { data: tickets, error } = await service
        .from('support_tickets')
        .select('*')
        .eq('user_id', ctx.userId)
        .eq('source', 'B2B')
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { tickets: tickets || [] });
    }

    if (path === '/tickets' && method === 'POST') {
      const body = await req.json();
      const subject = String(body.subject || '').trim().slice(0, 200);
      const message = String(body.message || '').trim().slice(0, 2000);
      if (!subject || !message) return jsonErr(req, 400, 'Subject and message are required.');
      const id = `TKT-${Date.now().toString(36).toUpperCase()}`;
      const ticketSource = String(body.source || 'B2B').toUpperCase() === 'D2C' ? 'D2C' : 'B2B';
      const { data: created, error } = await service
        .from('support_tickets')
        .insert({
          id,
          user_id: ctx.userId,
          source: ticketSource,
          name: String(body.name || ctx.profile.name || ctx.email || 'Blendsy User').slice(0, 120),
          email: String(body.email || ctx.email || '').trim().toLowerCase().slice(0, 160),
          category: String(body.category || (ticketSource === 'D2C' ? 'General Support' : 'Order & Dispatch')).slice(0, 80),
          priority: String(body.priority || 'Standard (24h)').slice(0, 60),
          subject,
          reference_id: String(body.reference || '').slice(0, 80),
          message,
          status: 'Open',
        })
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      if (ctx.userId) {
        await service.from('user_notifications').insert({
          user_id: ctx.userId,
          title: `Support Ticket #${created.id} Received`.slice(0, 160),
          description: `We received your support request ("${subject}"). Our Blendsy Support team will reply shortly.`.slice(0, 500),
          type: 'support',
          destination: ticketSource === 'B2B' ? 'Business Support Centre' : 'Help & support',
          is_read: false,
        });
      }
      return jsonOk(req, { ticket: created }, 201);
    }

    const tktPatch = path.match(/^\/tickets\/([^/]+)$/);
    if (tktPatch && method === 'PATCH') {
      const tktId = decodeURIComponent(tktPatch[1]);
      const body = await req.json();
      const status = body.status === 'Resolved' ? 'Resolved' : 'Open';
      const { data: updated, error } = await service
        .from('support_tickets')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', tktId)
        .eq('user_id', ctx.userId)
        .select('*')
        .single();
      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { ticket: updated });
    }

    // 4. POST /requests/:id/counteroffer — Records buyer counteroffer for ADMIN REVIEW ONLY
    const counterMatch = path.match(/^\/requests\/([^/]+)\/counteroffer$/);
    if (counterMatch && method === 'POST') {
      const reqId = decodeURIComponent(counterMatch[1]);
      const body = await req.json();
      const counterRate = Number(body.counterRate || 0);
      if (!Number.isFinite(counterRate) || counterRate <= 0) {
        return jsonErr(req, 400, 'Please enter a valid positive counteroffer rate.');
      }

      const { data: existing } = await service
        .from('b2b_requests')
        .select('*')
        .eq('id', reqId)
        .eq('user_id', ctx.userId)
        .maybeSingle();

      if (!existing) return jsonErr(req, 404, 'B2B request not found.');
      if (['Converted', 'Rejected'].includes(existing.status)) {
        return jsonErr(req, 409, `Cannot counteroffer a request in '${existing.status}' status.`);
      }

      const negotiation = Array.isArray(existing.negotiation) ? existing.negotiation : [];
      negotiation.push({
        actor: 'buyer',
        rate: counterRate,
        note: String(body.note || 'Buyer proposed counteroffer').slice(0, 300),
        at: new Date().toISOString(),
      });

      const { data: updated, error } = await service
        .from('b2b_requests')
        .update({
          counter_rate: counterRate,
          status: 'Countered',
          pipeline_stage: 'Awaiting admin quote revision',
          negotiation,
          updated_at: new Date().toISOString(),
        })
        .eq('id', reqId)
        .select('*')
        .single();

      if (error) return jsonErr(req, 400, error.message);
      return jsonOk(req, { request: updated });
    }

    // 5. POST /requests/:id/decision — Reject OR Accept ONLY admin-quoted, unexpired RFQ
    const decisionMatch = path.match(/^\/requests\/([^/]+)\/decision$/);
    if (decisionMatch && method === 'POST') {
      const reqId = decodeURIComponent(decisionMatch[1]);
      const body = await req.json();
      const decision = String(body.decision || '').toLowerCase();

      const { data: existing } = await service
        .from('b2b_requests')
        .select('*')
        .eq('id', reqId)
        .eq('user_id', ctx.userId)
        .maybeSingle();

      if (!existing) return jsonErr(req, 404, 'B2B request not found.');

      if (decision === 'reject') {
        if (existing.status === 'Converted') return jsonErr(req, 409, 'Converted quote cannot be rejected.');
        const { data: updated } = await service
          .from('b2b_requests')
          .update({ status: 'Rejected', pipeline_stage: 'Declined by buyer', updated_at: new Date().toISOString() })
          .eq('id', reqId)
          .select('*')
          .single();
        return jsonOk(req, { request: updated });
      }

      if (decision === 'accept') {
        if (!ctx.isApprovedB2B) {
          return jsonErr(req, 403, 'Approved B2B KYC is required before accepting a quotation.');
        }
        if (existing.status !== 'Quoted') {
          return jsonErr(
            req,
            409,
            'Only an active Admin-Quoted RFQ can be accepted. Pending or countered quotes require admin approval first.'
          );
        }

        const { data: orderResult, error: rpcErr } = await service.rpc('create_order_and_reserve_stock', {
          p_user_id: ctx.userId,
          p_channel: 'B2B',
          p_items: [{ b2b_quote_id: existing.id, qty: 1 }],
          p_delivery_address: body.deliveryAddress || {},
          p_delivery_option: 'standard',
          p_coupon_code: '',
          p_payment_method: String(body.paymentMethod || 'Razorpay'),
          p_idempotency_key: `rfq-accept:${existing.id}`,
        });

        if (rpcErr) return jsonErr(req, 400, rpcErr.message);
        return jsonOk(req, { ok: true, order: orderResult }, 201);
      }

      return jsonErr(req, 400, "Decision must be 'accept' or 'reject'.");
    }

    return jsonErr(req, 404, `Unknown b2b-portal route: ${method} ${path}`);
  } catch (err) {
    return jsonErr(req, 500, (err as Error).message || 'Internal server error.');
  }
});
