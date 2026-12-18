import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Heart,
  ImagePlus,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import { money, recipes as catalogRecipes, reelsData } from '../data/catalog';
import { Empty, Field, PageIntro } from './SharedUI';
import { CreatorStudioWorkspace } from './CreatorStudioWorkspace';
import { invokeEdgeFunction, isSupabaseConfigured } from '../services/supabaseClient';

function sanitizeCreatorList(rawCreators) {
  const seen = new Set();
  const cleaned = [];
  for (const c of rawCreators || []) {
    const rawName = String(c?.name || '').trim();
    const emailLow = String(c?.email || '').toLowerCase();
    if (
      !rawName ||
      c?.id === 'creator-demo-df77' ||
      /^demo creator$/i.test(rawName) ||
      /^creator (pending|rejected|approved)$/i.test(rawName) ||
      /spoof|sub\.creator\.|creator\.b\.|chef\.invited\.|pending\.creator\.|rejected\.creator\.|deactivated\.creator\./i.test(emailLow) ||
      /\b\d{4,}\b/.test(rawName)
    ) {
      continue;
    }
    const cleanName = rawName.replace(/\s+#?\d{3,}$/g, '').trim();
    const key = cleanName.toLowerCase();
    if (!cleanName || seen.has(key)) continue;
    seen.add(key);
    cleaned.push({
      ...c,
      name: cleanName,
      avatar: c.avatar || '/products/image-10.jpg',
      location: String(c.location || '').replace(/\s*\(demo\)/gi, '').trim(),
      speciality: c.speciality || 'Regional Indian Masalas',
      bio: c.bio || 'Small-batch spice maker crafting freshly roasted Indian blends.',
    });
  }
  return cleaned;
}

const EXPLORE_BLEND_FILTERS = [
  'All',
  'Trending',
  'New Launches',
  'Most Loved',
  'Regional',
  'Traditional',
];

function matchesBlendFilter(blend, filter) {
  if (filter === 'All') return true;
  const hay = `${blend.kind || ''} ${blend.collectionTag || ''} ${blend.name || ''} ${blend.note || ''}`.toLowerCase();
  if (filter === 'Trending') return hay.includes('trending') || blend.collectionTag === 'Trending';
  if (filter === 'New Launches') return hay.includes('new') || hay.includes('launch') || blend.collectionTag === 'Newly Launched';
  if (filter === 'Most Loved') return hay.includes('loved') || hay.includes('everyday') || blend.collectionTag === 'Most Loved';
  if (filter === 'Regional') return hay.includes('regional') || hay.includes('malabar') || hay.includes('coastal') || hay.includes('south indian');
  if (filter === 'Traditional') return hay.includes('traditional') || hay.includes('heirloom') || hay.includes('stone-ground') || hay.includes('roast');
  return true;
}

export function BlendCreatorsPage({
  creators,
  creatorBlends,
  wishlist,
  toggleWishlist,
  add,
  onOpenProduct,
  onOpenCreator,
  onOpenReel,
  onOpenRecipe,
  follows = [],
  toggleFollow,
  goRegister,
  goDashboard,
  isRegisteredCreator,
}) {
  const [filter, setFilter] = useState('All');
  const [selectedCreatorId, setSelectedCreatorId] = useState('All');
  const [showAllModal, setShowAllModal] = useState(false);
  const [dirSearch, setDirSearch] = useState('');
  const [activeStoryTip, setActiveStoryTip] = useState(null);

  const cleanCreators = useMemo(() => sanitizeCreatorList(creators), [creators]);
  const featuredCreators = useMemo(() => cleanCreators.slice(0, 5), [cleanCreators]);

  const approvedBlends = useMemo(
    () =>
      (creatorBlends || []).filter(
        (b) =>
          (b.status === 'Approved' || b.status === 'Published' || !b.status) &&
          b.active !== false &&
          !/\b\d{4,}\b/.test(String(b.creatorName || ''))
      ),
    [creatorBlends]
  );

  const spotlightCreator = featuredCreators[0] || null;
  const spotlightBlends = useMemo(() => {
    if (!spotlightCreator) return [];
    const own = approvedBlends.filter((b) => b.creatorId === spotlightCreator.id);
    return own.length > 0 ? own.slice(0, 3) : approvedBlends.slice(0, 2);
  }, [approvedBlends, spotlightCreator]);

  const visibleBlends = useMemo(() => {
    return approvedBlends.filter((b) => {
      const creatorOk = selectedCreatorId === 'All' || b.creatorId === selectedCreatorId;
      const filterOk = matchesBlendFilter(b, filter);
      return creatorOk && filterOk;
    });
  }, [approvedBlends, selectedCreatorId, filter]);

  const newFromCreators = useMemo(() => {
    const followedBlends = approvedBlends.filter((b) => follows.includes(b.creatorId));
    const source = followedBlends.length > 0 ? followedBlends : approvedBlends;
    return source.slice(0, 4);
  }, [approvedBlends, follows]);

  const creatorStories = useMemo(() => {
    const videoItems = (reelsData || []).slice(0, 2).map((r) => ({
      id: r.id,
      kind: 'Video',
      title: r.caption,
      creatorName: r.creatorName || 'Blendsy Kitchen',
      media: r.src,
      isVideo: r.type === 'video',
      onClick: () => onOpenReel?.(r.id),
    }));
    const recipeItems = (catalogRecipes || []).slice(0, 2).map((rec) => ({
      id: `rec-${rec.id}`,
      kind: 'Recipe & Tip',
      title: rec.title,
      subtitle: `${rec.time} · ${rec.blends?.slice(0, 2).join(', ') || 'Signature Masala'}`,
      creatorName: 'Blendsy Culinary Notes',
      media: rec.image || '/products/garam masala.png',
      isVideo: false,
      onClick: () => (onOpenRecipe ? onOpenRecipe(rec) : setActiveStoryTip(rec)),
    }));
    return [
      ...videoItems,
      ...recipeItems,
      {
        id: 'bts-roasting',
        kind: 'Behind the Scenes',
        title: 'Why slow sun-curing locks volatile oils in Malabar pepper',
        subtitle: 'From bamboo drying mats in Wayanad to our small-batch stone mills.',
        creatorName: spotlightCreator?.name || 'Meera Nair',
        media: '/products/pepper.webp',
        isVideo: false,
        onClick: () =>
          setActiveStoryTip({
            title: 'Why slow sun-curing locks volatile oils in Malabar pepper',
            note: 'Harvested at peak maturity and dried over 6 days on raised bamboo mats, Tellicherry peppercorns preserve piperine and citrus aromatics before stone-grinding in small 15 kg batches.',
            image: '/products/pepper.webp',
          }),
      },
    ];
  }, [onOpenReel, onOpenRecipe, spotlightCreator]);

  const filteredDirectory = useMemo(() => {
    const q = dirSearch.trim().toLowerCase();
    if (!q) return cleanCreators;
    return cleanCreators.filter((c) =>
      `${c.name} ${c.speciality} ${c.location} ${c.bio}`.toLowerCase().includes(q)
    );
  }, [cleanCreators, dirSearch]);

  return (
    <div className="creator-hub-flow">
      {/* Editorial Intro Band */}
      <section className="creator-hub-hero" aria-label="Blend Creators">
        <div className="creator-hub-hero-copy">
          <h1>Kitchens &amp; Spice Makers</h1>
          <p>
            Small-batch masalas roasted by regional cooks, home roasters and culinary specialists across India.
          </p>
          <div className="creator-hub-hero-actions">
            {!isRegisteredCreator ? (
              <button type="button" className="btn primary" onClick={goRegister}>
                Become a Creator
              </button>
            ) : (
              <button type="button" className="btn primary" onClick={goDashboard}>
                Creator Workspace
              </button>
            )}
          </div>
        </div>
        <div className="creator-hub-hero-media">
          <img
            src="/products/image-14.jpg"
            alt="Blendsy regional spices and creator masalas"
            loading="eager"
          />
        </div>
      </section>

      {/* 1. DISCOVER CREATORS — Horizontal 4–5 Featured Creators + View All */}
      <section className="creator-hub-section" aria-label="Discover Creators">
        <div className="creator-hub-head">
          <div>
            <h2>Discover Creators</h2>
            <p className="muted">Follow makers to hear first when fresh seasonal batches drop.</p>
          </div>
          <button
            type="button"
            className="text-link"
            onClick={() => setShowAllModal(true)}
            data-testid="view-all-creators-btn"
          >
            View All Creators ({cleanCreators.length}) <ArrowRight size={15} />
          </button>
        </div>

        <div className="creator-discover-rail" data-testid="discover-creators-rail">
          {featuredCreators.map((c) => {
            const isFollowing = follows.includes(c.id);
            const blendCount = approvedBlends.filter((b) => b.creatorId === c.id).length;
            return (
              <article className="creator-discover-card" key={c.id}>
                <div
                  className="creator-discover-photo"
                  onClick={() => onOpenCreator(c.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenCreator(c.id);
                    }
                  }}
                >
                  <img src={c.avatar} alt={c.name} loading="lazy" />
                </div>
                <div className="creator-discover-body">
                  <h3 onClick={() => onOpenCreator(c.id)}>{c.name}</h3>
                  <p className="creator-discover-spec">{c.speciality}</p>
                  <div className="creator-discover-meta">
                    <span>{c.location || 'India'}</span>
                    <span>·</span>
                    <span>{blendCount} {blendCount === 1 ? 'blend' : 'blends'}</span>
                  </div>
                  <div className="creator-discover-actions">
                    <button
                      type="button"
                      className={`btn sm ${isFollowing ? 'light' : 'primary'}`}
                      onClick={() => toggleFollow?.(c.id)}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                    <button
                      type="button"
                      className="btn sm ghost-dark"
                      onClick={() => onOpenCreator(c.id)}
                    >
                      View Profile
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 2. CREATOR SPOTLIGHT — Deep Herb Editorial Split */}
      {spotlightCreator && (
        <section className="creator-spotlight-band" aria-label="Creator Spotlight">
          <div className="creator-spotlight-left">
            <span className="creator-spotlight-tag">Creator Spotlight</span>
            <div className="creator-spotlight-person">
              <img src={spotlightCreator.avatar} alt={spotlightCreator.name} />
              <div>
                <h2>{spotlightCreator.name}</h2>
                <span>{spotlightCreator.speciality}{spotlightCreator.location ? ` · ${spotlightCreator.location}` : ''}</span>
              </div>
            </div>
            <p className="creator-spotlight-bio">{spotlightCreator.bio}</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
              <button
                type="button"
                className="btn primary"
                onClick={() => onOpenCreator(spotlightCreator.id)}
              >
                Explore {spotlightCreator.name.split(' ')[0]}&apos;s Kitchen
              </button>
              <button
                type="button"
                className="btn light"
                onClick={() => toggleFollow?.(spotlightCreator.id)}
              >
                {follows.includes(spotlightCreator.id) ? 'Following' : 'Follow Creator'}
              </button>
            </div>
          </div>

          <div className="creator-spotlight-right">
            {spotlightBlends.map((b) => (
              <article className="spotlight-blend-tile" key={b.id}>
                <img
                  src={b.image}
                  alt={b.name}
                  onClick={() => onOpenProduct(b)}
                />
                <div className="spotlight-blend-info">
                  <b onClick={() => onOpenProduct(b)}>{b.name}</b>
                  <span>{b.note}</span>
                  <div className="spotlight-blend-foot">
                    <strong className="num-tabular">{money(b.price)}</strong>
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => add(b)}
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 3. EXPLORE CREATOR BLENDS — Filterable Product Grid */}
      <section className="creator-hub-section" aria-label="Explore Creator Blends">
        <div className="creator-hub-head">
          <div>
            <h2>Explore Creator Blends</h2>
            <p className="muted">Small-batch regional roasts, weekday pantry mixes and signature masalas.</p>
          </div>
          {selectedCreatorId !== 'All' && (
            <button
              type="button"
              className="text-link"
              onClick={() => setSelectedCreatorId('All')}
            >
              Show all creators
            </button>
          )}
        </div>

        <div className="chips" style={{ marginBottom: 20 }}>
          {EXPLORE_BLEND_FILTERS.map((f) => (
            <button
              type="button"
              key={f}
              className={filter === f ? 'chip active' : 'chip'}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>

        {visibleBlends.length === 0 ? (
          <Empty
            title="No creator blends match this filter"
            desc="Try another filter to explore all approved creator masalas."
            action="Show all blends"
            onAction={() => {
              setFilter('All');
              setSelectedCreatorId('All');
            }}
          />
        ) : (
          <div className="product-grid creator-blends-grid">
            {visibleBlends.map((b) => {
              const inWish = wishlist.includes(b.id);
              return (
                <article className="product-card" key={b.id}>
                  <div className="product-image product-image-real">
                    <img
                      src={b.image}
                      alt={b.name}
                      className="product-art-image"
                      loading="lazy"
                      onClick={() => onOpenProduct(b)}
                    />
                    <button
                      type="button"
                      className={`save-btn ${inWish ? 'saved' : ''}`}
                      onClick={() => toggleWishlist(b.id)}
                      aria-label={inWish ? 'Remove from wishlist' : 'Add to wishlist'}
                    >
                      <Heart size={16} fill={inWish ? 'currentColor' : 'none'} />
                    </button>
                    <span className="product-kind">{b.collectionTag || b.kind}</span>
                  </div>
                  <div className="product-info">
                    <button
                      type="button"
                      className="creator-chip-btn"
                      onClick={() => onOpenCreator(b.creatorId)}
                    >
                      <img src={b.creatorAvatar} alt={b.creatorName} />
                      <span>By {b.creatorName}</span>
                    </button>
                    <h3 onClick={() => onOpenProduct(b)}>{b.name}</h3>
                    <p>{b.note}</p>
                    <div className="product-meta num-tabular">
                      <span>{(b.packSizes || [b.unit]).join(' / ')}</span>
                      <b>{b.price ? money(b.price) : 'Price pending'}</b>
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                      <button type="button" className="add-btn" onClick={() => add(b)}>
                        <Plus size={14} /> Add to Cart
                      </button>
                      <button type="button" className="btn light sm" onClick={() => onOpenProduct(b)}>
                        View
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. NEW FROM YOUR CREATORS — Natural Grain Band */}
      {newFromCreators.length > 0 && (
        <section className="creator-new-band" aria-label="New From Your Creators">
          <div className="creator-hub-head">
            <div>
              <h2>New From Your Creators</h2>
              <p className="muted">
                {follows.length > 0
                  ? 'Fresh small-batch releases from spice makers you follow.'
                  : 'Recently roasted masalas and seasonal jars just added to the shelf.'}
              </p>
            </div>
          </div>
          <div className="creator-new-row">
            {newFromCreators.map((b) => (
              <article className="creator-new-card" key={`new-${b.id}`}>
                <img
                  src={b.image}
                  alt={b.name}
                  onClick={() => onOpenProduct(b)}
                />
                <div className="creator-new-copy">
                  <span className="creator-new-by" onClick={() => onOpenCreator(b.creatorId)}>
                    {b.creatorName}
                  </span>
                  <h3 onClick={() => onOpenProduct(b)}>{b.name}</h3>
                  <p>{b.note}</p>
                  <div className="creator-new-foot">
                    <b className="num-tabular">{money(b.price)}</b>
                    <button type="button" className="btn sm dark" onClick={() => add(b)}>
                      Add to Cart
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 5. CREATOR STORIES — Videos, Recipes, Cooking Tips & Behind-the-Scenes */}
      <section className="creator-hub-section" aria-label="Creator Stories">
        <div className="creator-hub-head">
          <div>
            <h2>Creator Stories</h2>
            <p className="muted">Roasting reels, kitchen notes, recipes and behind-the-scenes craft.</p>
          </div>
        </div>
        <div className="creator-stories-grid">
          {creatorStories.map((st) => (
            <button
              type="button"
              key={st.id}
              className="creator-story-card"
              onClick={st.onClick}
            >
              <div className="creator-story-media">
                {st.isVideo ? (
                  <video src={st.media} muted loop playsInline preload="metadata" />
                ) : (
                  <img src={st.media} alt={st.title} loading="lazy" />
                )}
                <span className="creator-story-badge">
                  {st.isVideo && <Play size={11} />} {st.kind}
                </span>
              </div>
              <div className="creator-story-copy">
                <span className="creator-story-author">{st.creatorName}</span>
                <h3>{st.title}</h3>
                {st.subtitle && <p>{st.subtitle}</p>}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* View All Creators Modal */}
      {showAllModal && (
        <div className="modal-backdrop" onClick={() => setShowAllModal(false)}>
          <div className="modal-card creator-dir-modal" onClick={(e) => e.stopPropagation()}>
            <div className="creator-dir-head">
              <div>
                <h2>All Blendsy Creators</h2>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  {cleanCreators.length} verified spice makers &amp; regional kitchens
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowAllModal(false)}
                aria-label="Close creator directory"
              >
                <X size={18} />
              </button>
            </div>

            <div className="searchbox" style={{ marginBottom: 16 }}>
              <Search size={16} />
              <input
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
                placeholder="Search by creator name, region or speciality"
                aria-label="Search creators"
              />
            </div>

            <div className="creator-dir-list">
              {filteredDirectory.map((c) => {
                const isFollowing = follows.includes(c.id);
                return (
                  <div className="creator-dir-row" key={c.id}>
                    <img src={c.avatar} alt={c.name} />
                    <div className="creator-dir-info">
                      <b>{c.name}</b>
                      <span>{c.speciality}{c.location ? ` · ${c.location}` : ''}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={`btn sm ${isFollowing ? 'light' : 'primary'}`}
                        onClick={() => toggleFollow?.(c.id)}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                      <button
                        type="button"
                        className="btn sm ghost-dark"
                        onClick={() => {
                          setShowAllModal(false);
                          onOpenCreator(c.id);
                        }}
                      >
                        View Profile
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Story Note Lightbox */}
      {activeStoryTip && (
        <div className="modal-backdrop" onClick={() => setActiveStoryTip(null)}>
          <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{activeStoryTip.title}</h3>
              <button type="button" className="icon-btn" onClick={() => setActiveStoryTip(null)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            {activeStoryTip.image && (
              <img
                src={activeStoryTip.image}
                alt={activeStoryTip.title}
                style={{ width: '100%', height: 220, objectFit: 'cover', borderRadius: 8, marginBottom: 14 }}
              />
            )}
            <p style={{ lineHeight: 1.6, margin: 0 }}>{activeStoryTip.note || activeStoryTip.desc}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function CreatorProfilePage({
  creator,
  blends,
  wishlist,
  toggleWishlist,
  add,
  onOpenProduct,
  onOpenReel,
  onOpenRecipe,
  onBack,
  follows = [],
  toggleFollow,
  user,
  setToast,
}) {
  const [showMessageModal, setShowMessageModal] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [sentMessages, setSentMessages] = useState([]);

  useEffect(() => {
    if (!creator?.id) return;
    let active = true;
    const loadMessages = async () => {
      try {
        if (isSupabaseConfigured()) {
          if (!user) return;
          const data = await invokeEdgeFunction(
            `catalog/creators/${encodeURIComponent(creator.id)}/messages`,
            { method: 'GET' }
          );
          if (active && Array.isArray(data?.messages)) {
            setSentMessages(data.messages);
          }
          return;
        }
        const r = await fetch(`/api/creators/${encodeURIComponent(creator.id)}/messages`);
        const data = r.ok ? await r.json() : null;
        if (active && Array.isArray(data?.messages)) {
          setSentMessages(data.messages);
        }
      } catch {
        // leave empty safely
      }
    };
    loadMessages();
    return () => {
      active = false;
    };
  }, [creator?.id, user?.id]);

  if (!creator) return null;

  const cleanName = String(creator.name || '').replace(/\s+#?\d{3,}$/g, '').trim();
  const cleanLocation = String(creator.location || '').replace(/\s*\(demo\)/gi, '').trim();
  const published = (blends || []).filter(
    (b) =>
      b.creatorId === creator.id &&
      (b.status === 'Approved' || b.status === 'Published' || !b.status) &&
      b.active !== false
  );
  const videos = (reelsData || []).filter((r) => r.creatorId === creator.id);
  const creatorRecipes = (catalogRecipes || []).slice(0, 3);
  const isFollowing = follows.includes(creator.id);

  const sendMessage = async (e) => {
    e.preventDefault();
    const trimmed = msgText.trim();
    if (!trimmed) return;
    setSendingMsg(true);
    try {
      let saved;
      if (isSupabaseConfigured()) {
        saved = await invokeEdgeFunction(
          `catalog/creators/${encodeURIComponent(creator.id)}/messages`,
          {
            method: 'POST',
            body: {
              senderName: user?.name || 'Blendsy Customer',
              senderEmail: user?.email || '',
              message: trimmed,
            },
          }
        );
      } else {
        const res = await fetch(`/api/creators/${encodeURIComponent(creator.id)}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            senderName: user?.name || 'Blendsy Customer',
            senderEmail: user?.email || '',
            message: trimmed,
          }),
        });
        if (!res.ok) throw new Error('Could not send message');
        saved = await res.json();
      }
      setSentMessages((old) => [
        {
          id: saved.id,
          sender_name: saved.sender_name || saved.senderName || user?.name || 'Blendsy Customer',
          message: saved.message,
          created_at: saved.created_at || saved.createdAt || new Date().toISOString(),
        },
        ...old,
      ]);
      setMsgText('');
      setToast?.(`Message sent to ${cleanName}.`);
    } catch {
      setToast?.('Could not send message right now. Please try again.');
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <div className="creator-profile-flow">
      <button type="button" className="back-link" onClick={onBack}>
        <ArrowLeft size={15} /> Back to Blend Creators
      </button>

      {/* Editorial Creator Profile Hero */}
      <section className="creator-profile-hero-v2">
        <img src={creator.avatar} alt={cleanName} className="creator-profile-avatar-v2" />
        <div className="creator-profile-copy-v2">
          <div className="creator-profile-handle">{creator.handle}</div>
          <h1>{cleanName}</h1>
          <p className="creator-profile-bio">{creator.bio}</p>
          <div className="creator-profile-facts">
            <span>{creator.speciality}</span>
            {cleanLocation && (
              <>
                <span>·</span>
                <span>{cleanLocation}</span>
              </>
            )}
            <span>·</span>
            <span className="num-tabular">
              {(() => {
                const count = (creator.followers || 0) + (isFollowing ? 1 : 0);
                return `${count} ${count === 1 ? 'follower' : 'followers'}`;
              })()}
            </span>
            <span>·</span>
            <span>{published.length} {published.length === 1 ? 'masala' : 'masalas'}</span>
          </div>
          <div className="creator-profile-cta-row">
            <button
              type="button"
              className={`btn ${isFollowing ? 'light' : 'primary'}`}
              onClick={() => toggleFollow?.(creator.id)}
            >
              {isFollowing ? 'Following' : 'Follow'}
            </button>
            <button
              type="button"
              className="btn ghost-dark"
              onClick={() => setShowMessageModal(true)}
            >
              <MessageSquare size={15} /> Message Creator
            </button>
          </div>
        </div>
      </section>

      {/* Complete Masala Collection */}
      <section className="creator-hub-section">
        <div className="creator-hub-head">
          <div>
            <h2>{cleanName}&apos;s Masala Collection</h2>
            <p className="muted">Freshly ground in small batches with full ingredient traceability.</p>
          </div>
        </div>
        {published.length === 0 ? (
          <Empty
            title="No published blends yet"
            desc="This creator is preparing their next seasonal masala release."
          />
        ) : (
          <div className="product-grid creator-blends-grid">
            {published.map((b) => (
              <article className="product-card" key={b.id}>
                <div
                  className="product-image product-image-real"
                  onClick={() => onOpenProduct(b)}
                  role="button"
                  tabIndex={0}
                >
                  <img src={b.image} alt={b.name} className="product-art-image" />
                  <button
                    type="button"
                    className={`save-btn ${wishlist.includes(b.id) ? 'saved' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWishlist(b.id);
                    }}
                    aria-label="Toggle wishlist"
                  >
                    <Heart size={16} fill={wishlist.includes(b.id) ? 'currentColor' : 'none'} />
                  </button>
                </div>
                <div className="product-info">
                  <h3 onClick={() => onOpenProduct(b)}>{b.name}</h3>
                  <p>{b.note}</p>
                  <div className="product-meta num-tabular">
                    <span>{b.unit}</span>
                    <b>{b.price ? money(b.price) : 'Price pending'}</b>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                    <button type="button" className="add-btn" onClick={() => add(b)}>
                      <Plus size={14} /> Add to Cart
                    </button>
                    <button type="button" className="btn light sm" onClick={() => onOpenProduct(b)}>
                      View
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recipes & Signature Blends */}
      <section className="creator-hub-section">
        <div className="creator-hub-head">
          <div>
            <h2>Recipes &amp; Signature Pairings</h2>
            <p className="muted">How {cleanName.split(' ')[0]} uses these blends in everyday home cooking.</p>
          </div>
        </div>
        <div className="creator-stories-grid">
          {creatorRecipes.map((rec) => (
            <button
              type="button"
              key={rec.id}
              className="creator-story-card"
              onClick={() => onOpenRecipe?.(rec)}
            >
              <div className="creator-story-media">
                <img src={rec.image || '/products/garam masala.png'} alt={rec.title} loading="lazy" />
                <span className="creator-story-badge">{rec.time}</span>
              </div>
              <div className="creator-story-copy">
                <span className="creator-story-author">{rec.cuisine || 'Regional Kitchen'}</span>
                <h3>{rec.title}</h3>
                <p>{rec.note || rec.blends?.join(' · ')}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Creator Stories & Videos */}
      {videos.length > 0 && (
        <section className="creator-hub-section">
          <div className="creator-hub-head">
            <div>
              <h2>Stories &amp; Videos</h2>
              <p className="muted">Roasting reels and behind-the-scenes clips from {cleanName}.</p>
            </div>
          </div>
          <div className="creator-stories-grid">
            {videos.map((v) => (
              <button
                type="button"
                key={v.id}
                className="creator-story-card"
                onClick={() => onOpenReel?.(v.id)}
              >
                <div className="creator-story-media">
                  {v.type === 'video' ? (
                    <video src={v.src} muted loop playsInline preload="metadata" />
                  ) : (
                    <img src={v.src} alt={v.caption} loading="lazy" />
                  )}
                  <span className="creator-story-badge"><Play size={11} /> Watch</span>
                </div>
                <div className="creator-story-copy">
                  <h3>{v.caption}</h3>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Message Creator Modal */}
      {showMessageModal && (
        <div className="modal-backdrop" onClick={() => setShowMessageModal(false)}>
          <div className="modal-card creator-msg-modal" onClick={(e) => e.stopPropagation()}>
            <div className="creator-dir-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={creator.avatar}
                  alt={cleanName}
                  style={{ width: 42, height: 42, borderRadius: '50%', objectFit: 'cover' }}
                />
                <div>
                  <h3 style={{ margin: 0 }}>Message {cleanName}</h3>
                  <span className="muted tiny">{creator.speciality}</span>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowMessageModal(false)}
                aria-label="Close message dialog"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={sendMessage} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <textarea
                rows="4"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder={`Ask ${cleanName.split(' ')[0]} about spice heat levels, pairing tips, or upcoming batches...`}
                aria-label="Message to creator"
                required
                style={{
                  width: '100%',
                  padding: 12,
                  borderRadius: 8,
                  border: '1px solid var(--line)',
                  background: 'var(--paper)',
                  color: 'var(--ink)',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn light sm" onClick={() => setShowMessageModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary sm" disabled={sendingMsg}>
                  <Send size={14} /> {sendingMsg ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>

            {sentMessages.length > 0 && (
              <div className="creator-msg-history">
                <h4>Recent notes</h4>
                {sentMessages.slice(0, 4).map((m) => (
                  <div className="creator-msg-bubble" key={m.id}>
                    <b>{m.sender_name}</b>
                    <p>{m.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function CreatorRegisterPage({ onSubmitCreator, goDashboard, setToast }) {
  const [form, setForm] = useState(() => {
    try {
      return (
        JSON.parse(localStorage.getItem('blendsy-creator-draft') || 'null') || {
          name: '',
          email: '',
          phone: '',
          password: '',
          avatar: '/products/image-10.jpg',
          bio: '',
          speciality: '',
          cuisine: 'Regional Indian',
          location: '',
          social: '',
          experience: '',
          sampleBlend: '',
          sampleImage: '/products/garam masala.png',
        }
      );
    } catch {
      return {};
    }
  });
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleUpload = (field, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((old) => ({ ...old, [field]: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const saveDraft = () => {
    localStorage.setItem('blendsy-creator-draft', JSON.stringify(form));
    setToast('Application progress saved locally.');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name?.trim() || !form.email?.includes('@') || !form.phone?.trim() || !form.bio?.trim() || !form.speciality?.trim()) {
      setError('Please complete your name, email, phone, bio and spice speciality.');
      return;
    }
    try {
      await onSubmitCreator(form);
      localStorage.removeItem('blendsy-creator-draft');
      setSubmitted(true);
    } catch (err) {
      setError(err?.message || 'Could not submit your creator application. Please try again.');
    }
  };

  if (submitted) {
    return (
      <div className="success-state">
        <div className="success-icon">
          <Check size={32} />
        </div>
        <span className="eyebrow">APPLICATION SUBMITTED</span>
        <h1>Sent to Admin for Approval</h1>
        <p>
          Thank you for applying to join Blend Creators! Your application has been sent to the
          Blendsy Admin team with <b>Pending Approval</b> status. Once Admin approves your profile,
          you will receive a notification and your <b>Creator Workspace</b> will unlock automatically.
        </p>
        <button type="button" className="btn primary" onClick={onBack}>
          Back to Home
        </button>
      </div>
    );
  }

  return (
    <>
      <PageIntro
        eyebrow="BECOME A BLEND CREATOR"
        title="Register as a Creator"
        desc="Share your signature masalas with kitchens across India. Applications go through moderation before publishing."
      />
      <form className="form-card" onSubmit={handleSubmit}>
        <div className="form-grid">
          <Field
            label="Full name *"
            placeholder="Your name"
            value={form.name}
            onChange={(v) => setForm({ ...form, name: v })}
          />
          <Field
            label="Email address *"
            type="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={(v) => setForm({ ...form, email: v })}
          />
          <Field
            label="Mobile number *"
            placeholder="10-digit mobile"
            value={form.phone}
            onChange={(v) => setForm({ ...form, phone: v })}
          />
          <Field
            label="Password (for creator account)"
            type="password"
            placeholder="Min 6 characters"
            value={form.password}
            onChange={(v) => setForm({ ...form, password: v })}
          />
          <div className="field">
            <label>Profile image</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={form.avatar}
                alt="Profile preview"
                style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover' }}
              />
              <label className="upload-btn">
                <ImagePlus size={15} /> Upload photo
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleUpload('avatar', e)}
                />
              </label>
            </div>
          </div>
          <Field
            label="Spice speciality *"
            placeholder="e.g. Coastal Masalas, Smoked Rubs"
            value={form.speciality}
            onChange={(v) => setForm({ ...form, speciality: v })}
          />
          <Field
            label="Cuisine / category"
            placeholder="e.g. South Indian, North Indian, Fusion"
            value={form.cuisine}
            onChange={(v) => setForm({ ...form, cuisine: v })}
          />
          <Field
            label="Location"
            placeholder="City, State"
            value={form.location}
            onChange={(v) => setForm({ ...form, location: v })}
          />
          <Field
            label="Social profile link (optional)"
            placeholder="https://instagram.com/..."
            value={form.social}
            onChange={(v) => setForm({ ...form, social: v })}
          />
          <Field
            label="Cooking / blending experience"
            placeholder="e.g. 5 years home chef / spice roaster"
            value={form.experience}
            onChange={(v) => setForm({ ...form, experience: v })}
          />
          <div className="field wide">
            <label>Short creator biography *</label>
            <textarea
              rows="2"
              placeholder="Tell customers about your spice philosophy..."
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
            />
          </div>
          <div className="field wide">
            <label>Sample recipe or blend information</label>
            <textarea
              rows="2"
              placeholder="Describe one signature masala you plan to offer..."
              value={form.sampleBlend}
              onChange={(e) => setForm({ ...form, sampleBlend: e.target.value })}
            />
          </div>
          <div className="field wide">
            <label>Sample blend image</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={form.sampleImage}
                alt="Sample blend preview"
                style={{ width: 64, height: 64, borderRadius: 8, objectFit: 'cover' }}
              />
              <label className="upload-btn">
                <ImagePlus size={15} /> Upload sample image
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleUpload('sampleImage', e)}
                />
              </label>
            </div>
          </div>
        </div>
        {error && <div className="auth-error" style={{ marginBottom: 12 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="submit" className="btn primary">
            Submit creator application
          </button>
          <button type="button" className="btn light" onClick={saveDraft}>
            Save progress
          </button>
        </div>
      </form>
    </>
  );
}

export function CreatorDashboardPage({
  user,
  creatorProfile,
  setToast,
  onRequireAuth,
}) {
  return (
    <CreatorStudioWorkspace
      user={user}
      creatorProfile={creatorProfile}
      setToast={setToast}
      onRequireAuth={onRequireAuth}
    />
  );
}
