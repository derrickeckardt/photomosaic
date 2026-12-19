import React, { useState, useEffect, createContext, useContext } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';

// ============================================================================
// API HELPER
// ============================================================================

async function api(path, options = {}) {
  const opts = { credentials: 'same-origin', ...options };
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  const response = await fetch(path, opts);
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await response.json() : null;
  if (!response.ok) {
    throw new Error((data && data.error) || `Request failed (${response.status})`);
  }
  return data;
}

const money = (n) => `$${Number(n || 0).toFixed(2)}`;

// ============================================================================
// CART CONTEXT
// ============================================================================

const CartContext = createContext(null);
const useCart = () => useContext(CartContext);

function CartProvider({ children }) {
  const [items, setItems] = useState([]); // {mosaicId, mosaicTitle, productId, productName, unitPrice, quantity}

  const addItem = (mosaic, product, quantity) => {
    setItems((prev) => {
      // Backend creates one order per mosaic, so the cart holds a single mosaic.
      const differentMosaic = prev.length > 0 && prev[0].mosaicId !== mosaic.id;
      const base = differentMosaic ? [] : prev;
      const existing = base.find((i) => i.productId === product.id);
      if (existing) {
        return base.map((i) =>
          i.productId === product.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [
        ...base,
        {
          mosaicId: mosaic.id,
          mosaicTitle: mosaic.title,
          productId: product.id,
          productName: product.name,
          unitPrice: product.retail_price,
          quantity,
        },
      ];
    });
  };

  const removeItem = (productId) =>
    setItems((prev) => prev.filter((i) => i.productId !== productId));

  const setQuantity = (productId, quantity) =>
    setItems((prev) =>
      prev
        .map((i) => (i.productId === productId ? { ...i, quantity } : i))
        .filter((i) => i.quantity > 0)
    );

  const clear = () => setItems([]);

  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const count = items.reduce((sum, i) => sum + i.quantity, 0);
  const mosaicId = items[0]?.mosaicId || null;
  const mosaicTitle = items[0]?.mosaicTitle || null;

  return (
    <CartContext.Provider
      value={{ items, addItem, removeItem, setQuantity, clear, subtotal, count, mosaicId, mosaicTitle }}
    >
      {children}
    </CartContext.Provider>
  );
}

// ============================================================================
// MAIN APP COMPONENT
// ============================================================================

export default function MosaicApp() {
  return (
    <CartProvider>
      <MosaicAppInner />
    </CartProvider>
  );
}

function MosaicAppInner() {
  const [currentPage, setCurrentPage] = useState('home');
  const [user, setUser] = useState(null);
  const [storeMosaic, setStoreMosaic] = useState(null);
  const [checkout, setCheckout] = useState(null); // {order, clientSecret}
  const [stripePromise, setStripePromise] = useState(null);

  useEffect(() => {
    checkAuth();
    api('/api/config')
      .then((cfg) => {
        if (cfg.stripe_public_key) setStripePromise(loadStripe(cfg.stripe_public_key));
      })
      .catch(() => {});
  }, []);

  const checkAuth = async () => {
    try {
      const data = await api('/api/auth/me');
      setUser(data.user);
    } catch (error) {
      setUser(null);
    }
  };

  const goToStore = (mosaic) => {
    setStoreMosaic(mosaic);
    setCurrentPage('store');
  };

  const nav = { currentPage, setCurrentPage, goToStore, setCheckout };

  return (
    <div className="app">
      <Navigation user={user} setUser={setUser} {...nav} />

      <main className="main-content">
        {currentPage === 'home' && <HomePage user={user} setCurrentPage={setCurrentPage} />}
        {currentPage === 'create' && user && <CreateMosaicPage {...nav} user={user} />}
        {currentPage === 'gallery' && user && <GalleryPage user={user} {...nav} />}
        {currentPage === 'store' && user && <StorePage mosaic={storeMosaic} {...nav} />}
        {currentPage === 'cart' && user && <CartPage {...nav} />}
        {currentPage === 'checkout' && user && checkout && (
          <CheckoutPage checkout={checkout} stripePromise={stripePromise} {...nav} />
        )}
        {currentPage === 'orders' && user && <OrdersPage {...nav} />}
        {currentPage === 'login' && <LoginPage setUser={setUser} setCurrentPage={setCurrentPage} />}
        {currentPage === 'signup' && <SignupPage setUser={setUser} setCurrentPage={setCurrentPage} />}
      </main>

      <Footer />
    </div>
  );
}

// ============================================================================
// NAVIGATION
// ============================================================================

function Navigation({ user, setUser, currentPage, setCurrentPage }) {
  const cart = useCart();

  const handleLogout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch (e) {
      /* ignore */
    }
    cart.clear();
    setUser(null);
    setCurrentPage('home');
  };

  return (
    <nav className="navbar">
      <div className="nav-container">
        <div className="nav-brand" onClick={() => setCurrentPage('home')}>
          <span className="logo-icon">🎨</span>
          <h1>MosaicStudio</h1>
        </div>

        <div className="nav-menu">
          <button className="nav-link" onClick={() => setCurrentPage('home')}>
            Home
          </button>

          {user ? (
            <>
              <button className="nav-link" onClick={() => setCurrentPage('create')}>
                Create
              </button>
              <button className="nav-link" onClick={() => setCurrentPage('gallery')}>
                My Mosaics
              </button>
              <button className="nav-link" onClick={() => setCurrentPage('orders')}>
                My Orders
              </button>
              <button className="nav-link cart-link" onClick={() => setCurrentPage('cart')}>
                Cart{cart.count > 0 ? ` (${cart.count})` : ''}
              </button>
              <button className="nav-link logout" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <>
              <button className="nav-link" onClick={() => setCurrentPage('login')}>
                Login
              </button>
              <button className="nav-link signup" onClick={() => setCurrentPage('signup')}>
                Sign Up
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}

// ============================================================================
// HOME PAGE
// ============================================================================

function HomePage({ user, setCurrentPage }) {
  const handleGetStarted = () => {
    if (user) {
      setCurrentPage('create');
    } else {
      setCurrentPage('signup');
    }
  };

  return (
    <div className="home-page">
      <section className="hero">
        <div className="hero-content">
          <h2 className="hero-title">Transform Your Photos Into Mosaic Masterpieces</h2>
          <p className="hero-subtitle">Create stunning photo mosaics and order premium prints, canvases, and framed artwork</p>

          <div className="cta-buttons">
            <button className="btn btn-primary" onClick={handleGetStarted}>Get Started Free</button>
            <button className="btn btn-secondary" onClick={() => document.querySelector('.features').scrollIntoView({ behavior: 'smooth' })}>Learn More</button>
          </div>
        </div>

        <div className="hero-visual">
          <div className="mosaic-preview">
            <div className="preview-grid">
              {Array.from({ length: 16 }).map((_, i) => (
                <div key={i} className={`grid-cell cell-${i}`}></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="features">
        <h2 className="section-title">How It Works</h2>

        <div className="features-grid">
          <FeatureCard
            icon="📤"
            title="Upload"
            description="Upload your target image and tile photos"
          />
          <FeatureCard
            icon="✨"
            title="Generate"
            description="Our AI creates a beautiful mosaic instantly"
          />
          <FeatureCard
            icon="🖨️"
            title="Print"
            description="Order high-quality prints, canvases, or framed art"
          />
          <FeatureCard
            icon="🚚"
            title="Deliver"
            description="Fast shipping to your doorstep"
          />
        </div>
      </section>

      <section className="product-showcase">
        <h2 className="section-title">Available Products</h2>

        <div className="products-grid">
          <ProductShowcase
            category="Posters"
            sizes={['18×24"', '24×36"', '36×48"']}
            price="$24.99+"
            icon="🖼️"
          />
          <ProductShowcase
            category="Canvas"
            sizes={['12×16"', '16×20"', '20×24"']}
            price="$39.99+"
            icon="🎨"
          />
          <ProductShowcase
            category="Framed"
            sizes={['11×14"', '16×20"']}
            price="$49.99+"
            icon="🖌️"
          />
        </div>
      </section>

      <section className="testimonials">
        <h2 className="section-title">Loved By Creators</h2>

        <div className="testimonials-grid">
          <Testimonial
            text="These mosaics are absolutely stunning! The quality is incredible."
            author="Sarah M."
          />
          <Testimonial
            text="Best way to turn my family photos into wall art. Highly recommend!"
            author="James P."
          />
          <Testimonial
            text="The framed option is gorgeous. Makes a perfect gift!"
            author="Emma K."
          />
        </div>
      </section>
    </div>
  );
}

function FeatureCard({ icon, title, description }) {
  return (
    <div className="feature-card">
      <div className="feature-icon">{icon}</div>
      <h3 className="feature-title">{title}</h3>
      <p className="feature-description">{description}</p>
    </div>
  );
}

function ProductShowcase({ category, sizes, price, icon }) {
  return (
    <div className="product-showcase-card">
      <div className="showcase-icon">{icon}</div>
      <h3>{category}</h3>
      <div className="showcase-sizes">
        {sizes.map(size => <span key={size} className="size-tag">{size}</span>)}
      </div>
      <p className="showcase-price">{price}</p>
      <button className="btn btn-small">Learn More</button>
    </div>
  );
}

function Testimonial({ text, author }) {
  return (
    <div className="testimonial">
      <p className="testimonial-text">"{text}"</p>
      <p className="testimonial-author">— {author}</p>
    </div>
  );
}

// ============================================================================
// CREATE MOSAIC PAGE
// ============================================================================

function CreateMosaicPage({ setCurrentPage, goToStore, user }) {
  const [targetImage, setTargetImage] = useState(null);
  const [tileImages, setTileImages] = useState([]);
  const [title, setTitle] = useState('My Mosaic');
  const [width, setWidth] = useState(4320);
  const [height, setHeight] = useState(2880);
  const [tileSize, setTileSize] = useState(120);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleTargetImageChange = (e) => {
    setTargetImage(e.target.files[0]);
  };

  const handleTileImagesChange = (e) => {
    setTileImages(Array.from(e.target.files));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!targetImage || tileImages.length === 0) {
      setError('Please select a target image and tile images');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('target_image', targetImage);
      tileImages.forEach(file => formData.append('tiles', file));
      formData.append('title', title);
      formData.append('width', width);
      formData.append('height', height);
      formData.append('tile_size', tileSize);

      const data = await api('/api/mosaic/create', { method: 'POST', body: formData });
      goToStore(data.mosaic);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="create-mosaic-page">
      <div className="create-container">
        <h2 className="page-title">Create Your Mosaic</h2>

        <form className="mosaic-form" onSubmit={handleSubmit}>
          <div className="form-section">
            <h3>Basic Information</h3>

            <div className="form-group">
              <label htmlFor="title">Mosaic Title</label>
              <input
                id="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Give your mosaic a name"
              />
            </div>
          </div>

          <div className="form-section">
            <h3>Images</h3>

            <div className="form-group">
              <label htmlFor="target">Target Image (the image you want to recreate)</label>
              <div className="file-input-wrapper">
                <input
                  id="target"
                  type="file"
                  accept="image/*"
                  onChange={handleTargetImageChange}
                  className="file-input"
                />
                <div className="file-input-label">
                  {targetImage ? (
                    <span>✓ {targetImage.name}</span>
                  ) : (
                    <span>Click to upload or drag and drop</span>
                  )}
                </div>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="tiles">Tile Images (at least 100 recommended)</label>
              <div className="file-input-wrapper">
                <input
                  id="tiles"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleTileImagesChange}
                  className="file-input"
                />
                <div className="file-input-label">
                  {tileImages.length > 0 ? (
                    <span>✓ {tileImages.length} images selected</span>
                  ) : (
                    <span>Click to upload or drag and drop multiple images</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="form-section">
            <h3>Settings</h3>

            <div className="settings-grid">
              <div className="form-group">
                <label htmlFor="width">Width (pixels)</label>
                <select id="width" value={width} onChange={(e) => setWidth(Number(e.target.value))}>
                  <option value={1920}>1920</option>
                  <option value={3840}>3840</option>
                  <option value={4320}>4320 (36"×24")</option>
                  <option value={7200}>7200 (Large)</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="height">Height (pixels)</label>
                <select id="height" value={height} onChange={(e) => setHeight(Number(e.target.value))}>
                  <option value={1440}>1440</option>
                  <option value={2880}>2880 (36"×24")</option>
                  <option value={5400}>5400 (Large)</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="tileSize">Tile Size (pixels)</label>
                <select id="tileSize" value={tileSize} onChange={(e) => setTileSize(Number(e.target.value))}>
                  <option value={60}>60 (fine detail)</option>
                  <option value={80}>80</option>
                  <option value={120}>120 (recommended)</option>
                  <option value={160}>160 (fast)</option>
                </select>
              </div>
            </div>

            <div className="settings-info">
              <p>📊 Your mosaic will be {width}×{height}px with {(width/tileSize)*(height/tileSize)} tiles</p>
            </div>
          </div>

          {error && <div className="error-message">{error}</div>}

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Creating Mosaic...' : 'Create Mosaic'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// GALLERY PAGE
// ============================================================================

function GalleryPage({ user, goToStore }) {
  const [mosaics, setMosaics] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMosaics();
  }, []);

  const fetchMosaics = async () => {
    try {
      const data = await api('/api/mosaic');
      setMosaics(data.mosaics);
    } catch (error) {
      console.error('Failed to fetch mosaics:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="gallery-page">
      <div className="gallery-container">
        <h2 className="page-title">My Mosaics</h2>

        {loading ? (
          <div className="loading">Loading your mosaics...</div>
        ) : mosaics.length === 0 ? (
          <div className="empty-state">
            <p>You haven't created any mosaics yet</p>
            <p>Get started by uploading photos!</p>
          </div>
        ) : (
          <div className="mosaics-grid">
            {mosaics.map(mosaic => (
              <MosaicCard key={mosaic.id} mosaic={mosaic} goToStore={goToStore} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MosaicCard({ mosaic, goToStore }) {
  return (
    <div className="mosaic-card">
      <div className="mosaic-thumbnail">
        <img
          src={`/api/mosaic/${mosaic.id}/image`}
          alt={mosaic.title}
          loading="lazy"
          onError={(e) => { e.target.style.display = 'none'; }}
        />
      </div>
      <div className="mosaic-info">
        <h3>{mosaic.title}</h3>
        <p className="mosaic-date">{new Date(mosaic.created_at).toLocaleDateString()}</p>
        <p className="mosaic-size">{mosaic.width}×{mosaic.height}</p>

        <div className="mosaic-actions">
          <a className="btn btn-small" href={`/api/mosaic/${mosaic.id}/download`}>Download</a>
          <button className="btn btn-small btn-primary" onClick={() => goToStore(mosaic)}>Order Print</button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// STORE PAGE - pick print products for a mosaic
// ============================================================================

function StorePage({ mosaic, setCurrentPage }) {
  const cart = useCart();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [added, setAdded] = useState(null);

  useEffect(() => {
    api('/api/products')
      .then((data) => setProducts(data.products))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (!mosaic) {
    return (
      <div className="store-page">
        <div className="store-container">
          <p>Pick a mosaic from <button className="link-btn" onClick={() => setCurrentPage('gallery')}>My Mosaics</button> to order prints.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="store-page">
      <div className="store-container">
        <h2 className="page-title">Order Prints</h2>
        <p className="store-subtitle">For mosaic: <strong>{mosaic.title}</strong></p>

        {cart.mosaicId && cart.mosaicId !== mosaic.id && (
          <div className="notice">
            Your cart has items for "{cart.mosaicTitle}". Adding a print here will replace them.
          </div>
        )}

        {loading && <div className="loading">Loading products...</div>}
        {error && <div className="error-message">{error}</div>}

        <div className="store-products">
          {products.map((product) => (
            <ProductRow
              key={product.id}
              product={product}
              onAdd={(qty) => {
                cart.addItem(mosaic, product, qty);
                setAdded(product.id);
                setTimeout(() => setAdded(null), 1500);
              }}
              justAdded={added === product.id}
            />
          ))}
        </div>

        {cart.count > 0 && (
          <div className="store-footer">
            <span>{cart.count} item(s) · {money(cart.subtotal)}</span>
            <button className="btn btn-primary" onClick={() => setCurrentPage('cart')}>
              Go to Cart
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ProductRow({ product, onAdd, justAdded }) {
  const [qty, setQty] = useState(1);
  return (
    <div className="product-row">
      <div className="product-row-info">
        <h3>{product.name}</h3>
        <p className="product-row-meta">{product.category} · {product.size}</p>
        {product.description && <p className="product-row-desc">{product.description}</p>}
      </div>
      <div className="product-row-price">{money(product.retail_price)}</div>
      <div className="product-row-actions">
        <input
          type="number"
          min="1"
          max="99"
          value={qty}
          onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
        />
        <button className="btn btn-small btn-primary" onClick={() => onAdd(qty)}>
          {justAdded ? '✓ Added' : 'Add to Cart'}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// CART PAGE - review items + shipping address, then create order & checkout
// ============================================================================

const EMPTY_ADDRESS = {
  name: '',
  address1: '',
  address2: '',
  city: '',
  state: '',
  country: 'US',
  zip: '',
};

function CartPage({ setCurrentPage, setCheckout }) {
  const cart = useCart();
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const tax = cart.subtotal * 0.08;
  const shipping = cart.subtotal > 0 ? 10 : 0;
  const total = cart.subtotal + tax + shipping;

  const setField = (field) => (e) => setAddress((a) => ({ ...a, [field]: e.target.value }));

  const handleCheckout = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const orderResp = await api('/api/order', {
        method: 'POST',
        body: {
          mosaic_id: cart.mosaicId,
          shipping_address: address,
          items: cart.items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
        },
      });
      const order = orderResp.order;
      const checkoutResp = await api(`/api/order/${order.id}/checkout`, { method: 'POST' });
      setCheckout({ order, clientSecret: checkoutResp.client_secret });
      setCurrentPage('checkout');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (cart.count === 0) {
    return (
      <div className="cart-page">
        <div className="cart-container">
          <h2 className="page-title">Your Cart</h2>
          <div className="empty-state">
            <p>Your cart is empty.</p>
            <button className="btn btn-primary" onClick={() => setCurrentPage('gallery')}>
              Browse My Mosaics
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cart-page">
      <div className="cart-container">
        <h2 className="page-title">Your Cart</h2>
        <p className="store-subtitle">Prints of <strong>{cart.mosaicTitle}</strong></p>

        <div className="cart-items">
          {cart.items.map((item) => (
            <div key={item.productId} className="cart-item">
              <div className="cart-item-info">
                <h3>{item.productName}</h3>
                <p>{money(item.unitPrice)} each</p>
              </div>
              <input
                className="cart-item-qty"
                type="number"
                min="0"
                max="99"
                value={item.quantity}
                onChange={(e) => cart.setQuantity(item.productId, Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
              />
              <div className="cart-item-total">{money(item.unitPrice * item.quantity)}</div>
              <button className="link-btn" onClick={() => cart.removeItem(item.productId)}>Remove</button>
            </div>
          ))}
        </div>

        <div className="cart-summary">
          <div><span>Subtotal</span><span>{money(cart.subtotal)}</span></div>
          <div><span>Tax (8%)</span><span>{money(tax)}</span></div>
          <div><span>Shipping</span><span>{money(shipping)}</span></div>
          <div className="cart-summary-total"><span>Total</span><span>{money(total)}</span></div>
        </div>

        <form className="address-form" onSubmit={handleCheckout}>
          <h3>Shipping Address</h3>
          <div className="form-group">
            <label>Full Name</label>
            <input value={address.name} onChange={setField('name')} required />
          </div>
          <div className="form-group">
            <label>Address Line 1</label>
            <input value={address.address1} onChange={setField('address1')} required />
          </div>
          <div className="form-group">
            <label>Address Line 2 (optional)</label>
            <input value={address.address2} onChange={setField('address2')} />
          </div>
          <div className="settings-grid">
            <div className="form-group">
              <label>City</label>
              <input value={address.city} onChange={setField('city')} required />
            </div>
            <div className="form-group">
              <label>State / Province</label>
              <input value={address.state} onChange={setField('state')} required />
            </div>
          </div>
          <div className="settings-grid">
            <div className="form-group">
              <label>Country Code</label>
              <input value={address.country} onChange={setField('country')} maxLength={2} required />
            </div>
            <div className="form-group">
              <label>ZIP / Postal Code</label>
              <input value={address.zip} onChange={setField('zip')} required />
            </div>
          </div>

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Preparing checkout...' : `Checkout · ${money(total)}`}
          </button>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// CHECKOUT PAGE - Stripe payment
// ============================================================================

function CheckoutPage({ checkout, stripePromise, setCurrentPage }) {
  const cart = useCart();

  if (!checkout.clientSecret) {
    return (
      <div className="checkout-page">
        <div className="checkout-container">
          <h2 className="page-title">Checkout</h2>
          <div className="error-message">
            Payment could not be initialized. Please check that Stripe is configured on the server.
          </div>
        </div>
      </div>
    );
  }

  if (!stripePromise) {
    return (
      <div className="checkout-page">
        <div className="checkout-container">
          <h2 className="page-title">Checkout</h2>
          <div className="error-message">Stripe is not configured. Set STRIPE_PUBLIC_KEY on the server.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="checkout-page">
      <div className="checkout-container">
        <h2 className="page-title">Checkout</h2>
        <div className="cart-summary">
          <div><span>Order</span><span>#{checkout.order.id.slice(0, 8)}</span></div>
          <div className="cart-summary-total"><span>Total</span><span>{money(checkout.order.total)}</span></div>
        </div>

        <Elements stripe={stripePromise} options={{ clientSecret: checkout.clientSecret }}>
          <PaymentForm
            order={checkout.order}
            onSuccess={() => {
              cart.clear();
              setCurrentPage('orders');
            }}
            onCancel={() => setCurrentPage('cart')}
          />
        </Elements>
      </div>
    </div>
  );
}

function PaymentForm({ order, onSuccess, onCancel }) {
  const stripe = useStripe();
  const elements = useElements();
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;

    setProcessing(true);
    setError(null);

    const { error: confirmError } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href },
      redirect: 'if_required',
    });

    if (confirmError) {
      setError(confirmError.message);
      setProcessing(false);
      return;
    }

    onSuccess();
  };

  return (
    <form className="payment-form" onSubmit={handleSubmit}>
      <PaymentElement />
      {error && <div className="error-message">{error}</div>}
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={processing}>
          Back
        </button>
        <button type="submit" className="btn btn-primary" disabled={!stripe || processing}>
          {processing ? 'Processing...' : `Pay ${money(order.total)}`}
        </button>
      </div>
    </form>
  );
}

// ============================================================================
// ORDERS PAGE - order history
// ============================================================================

function OrdersPage({ goToStore, setCurrentPage }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/api/order')
      .then((data) => setOrders(data.orders))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="orders-page">
      <div className="orders-container">
        <h2 className="page-title">My Orders</h2>

        {loading && <div className="loading">Loading orders...</div>}
        {error && <div className="error-message">{error}</div>}

        {!loading && orders.length === 0 && (
          <div className="empty-state">
            <p>You haven't placed any orders yet.</p>
            <button className="btn btn-primary" onClick={() => setCurrentPage('gallery')}>
              Browse My Mosaics
            </button>
          </div>
        )}

        {orders.map((order) => (
          <div key={order.id} className="order-card">
            <div className="order-card-header">
              <span className="order-id">Order #{order.id.slice(0, 8)}</span>
              <span className={`order-status status-${order.status}`}>{order.status}</span>
            </div>
            <p className="order-date">{new Date(order.created_at).toLocaleString()}</p>
            <ul className="order-items">
              {order.items.map((item) => (
                <li key={item.id}>
                  {item.quantity} × product #{item.product_id} — {money(item.total_price)}
                </li>
              ))}
            </ul>
            <div className="order-card-footer">
              <span>Payment: {order.payment_status}</span>
              <span className="order-total">{money(order.total)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// LOGIN PAGE
// ============================================================================

function LoginPage({ setUser, setCurrentPage }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      setUser(data.user);
      setCurrentPage('home');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-form-container">
        <h2>Welcome Back</h2>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <p className="auth-switch">
          Don't have an account? <a href="#" onClick={() => setCurrentPage('signup')}>Sign up</a>
        </p>
      </div>
    </div>
  );
}

// ============================================================================
// SIGNUP PAGE
// ============================================================================

function SignupPage({ setUser, setCurrentPage }) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: { username, email, password },
      });
      setUser(data.user);
      setCurrentPage('home');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-form-container">
        <h2>Join MosaicStudio</h2>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Confirm Password</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Creating Account...' : 'Sign Up'}
          </button>
        </form>

        <p className="auth-switch">
          Already have an account? <a href="#" onClick={() => setCurrentPage('login')}>Login</a>
        </p>
      </div>
    </div>
  );
}

// ============================================================================
// FOOTER
// ============================================================================

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-container">
        <div className="footer-content">
          <div className="footer-section">
            <h4>MosaicStudio</h4>
            <p>Transform your photos into stunning mosaic art</p>
          </div>

          <div className="footer-section">
            <h4>Products</h4>
            <ul>
              <li><a href="#">Posters</a></li>
              <li><a href="#">Canvas</a></li>
              <li><a href="#">Framed Art</a></li>
            </ul>
          </div>

          <div className="footer-section">
            <h4>Support</h4>
            <ul>
              <li><a href="#">FAQ</a></li>
              <li><a href="#">Contact</a></li>
              <li><a href="#">Privacy</a></li>
            </ul>
          </div>

          <div className="footer-section">
            <h4>Follow</h4>
            <div className="social-links">
              <a href="#">Twitter</a>
              <a href="#">Instagram</a>
              <a href="#">Pinterest</a>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <p>&copy; 2024 MosaicStudio. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
