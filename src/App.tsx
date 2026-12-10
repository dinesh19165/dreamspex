import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import LuxuryLoader from './components/ui/LuxuryLoader';
import HomePage from './pages/HomePage';
import ShopPage from './pages/ShopPage';
import ProductDetailPage from './pages/ProductDetailPage';
import CategoriesPage from './pages/CategoriesPage';
import MembershipPage from './pages/MembershipPage';
import MembershipCheckoutPage from './pages/MembershipCheckoutPage';
import OffersPage from './pages/OffersPage';
import ReferralPage from './pages/ReferralPage';
import FranchisePage from './pages/FranchisePage';
import FranchiseApplicationPage from './pages/FranchiseApplicationPage';
import AdminFranchiseApplicationsPage from './pages/AdminFranchiseApplicationsPage';
import FranchiseSetupPage from './pages/FranchiseSetupPage';
import ServicesPage from './pages/ServicesPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import FaqPage from './pages/FaqPage';
import CheckoutPage from './pages/CheckoutPage';
import CartPage from './pages/CartPage';
import OtherPages from './pages/OtherPages';
import ScrollProgressBar from './components/ui/ScrollProgressBar';
import ScrollToTop from './components/ui/ScrollToTop';
import WhatsAppSupport from './components/ui/WhatsAppSupport';
import { AfterSalesPage, OrderConfirmationPage, OrderTrackingPage, PaymentPage } from './pages/CustomerFlowPages';
import VirtualTryOnPage from './pages/VirtualTryOnPage';
import PrescriptionPage from './pages/PrescriptionPage';
import AuthPage from './pages/AuthPage';
import AuthExpirationHandler from './components/auth/AuthExpirationHandler';
import { useAuth } from './context/useAuth';
import { AccountPage, DashboardPage, OrdersPage, WalletPage, WishlistPage } from './pages/AccountPages';
import { AdminLoginPage, CustomerLoginPage, FranchiseLoginPage } from './pages/RoleLoginPages';
import {
  AddFranchisePage,
  FranchiseDashboardPage,
  FranchiseDetailPage,
  FranchiseManagementPage,
  FranchiseOrderDetailPage,
  FranchiseOrdersPage,
  FranchiseProductsPage,
  FranchiseUsersPage,
  FranchiseCustomersPage,
  FranchiseInventoryPage,
  FranchiseProfilePage,
  SuperAdminInventoryPage,
  SuperAdminProfilePage,
  SuperAdminUsersPage,
  ReportsPage,
  SuperAdminProductsPage,
  SuperAdminProductEditorPage,
  SuperAdminSettingsPage,
  SuperAdminGstSettingsPage,
  DeliveryFeeManagementPage,
} from './pages/FranchiseSystemPages';
import HomepageBuilderPage from './pages/HomepageBuilderPage';
import MainCategoryManagementPage from './pages/MainCategoryManagementPage';
import { AdminCustomersPage, AdminDashboardPage, AdminLensManagementPage, AdminOrdersPage } from './pages/AdminPages';
import AdminOffersPage from './pages/AdminOffersPage';
import AdminMembershipPage from './pages/AdminMembershipPage';
import { AdminReturnsPage, CustomerReturnsPage, ReturnRequestPage } from './pages/ReturnPages';
import DeliveryBatchPage from './pages/DeliveryBatchPage';
import LoyaltyPage from './pages/LoyaltyPage';
import { AdminLoyaltyReportsPage, AdminLoyaltySettingsPage } from './pages/AdminLoyaltyPage';
import AdminProductReviewsPage from './pages/AdminProductReviewsPage';
import AdminCustomerSmsPage from './pages/AdminCustomerSmsPage';
import AdminPromotionalSmsPage from './pages/AdminPromotionalSmsPage';
import StoreLocatorPage from './pages/StoreLocatorPage';
import MaintenancePage from './pages/MaintenancePage';
import AdminMaintenancePage from './pages/AdminMaintenancePage';
import AdminActivityLogsPage from './pages/AdminActivityLogsPage';
import { useMaintenance } from './context/MaintenanceContext';
import ProfileCompletionPage from './pages/ProfileCompletionPage';
import { profileService } from './services/profileService';

function RootEntry({ onReady, onTaglineChange }: { onReady: () => void; onTaglineChange: (tagline: string | null) => void }) {
  return <HomePage onInitialDataReady={onReady} onTaglineChange={onTaglineChange} />;
}

function CustomerRoute({ children, allowGuest = false }: { children: React.ReactNode; allowGuest?: boolean }) {
  const { isAuthenticated, role, user } = useAuth();
  const location = useLocation();
  const [profileStatus, setProfileStatus] = useState<{
    token: string;
    state: 'loading' | 'ready' | 'error';
    required: boolean;
    message?: string;
  } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!isAuthenticated || role !== 'CUSTOMER') return;
    const token = user?.accessToken;
    if (!token) {
      setProfileStatus({ token: '', state: 'error', required: true, message: 'Your session needs to be refreshed. Sign in again to continue.' });
      return;
    }
    let active = true;
    setProfileStatus({ token, state: 'loading', required: false });
    profileService.get(token).then((profile) => {
      if (active) setProfileStatus({ token, state: 'ready', required: profile.profileCompletionRequired });
    }).catch((reason: unknown) => {
      if (active) setProfileStatus({
        token, state: 'error', required: false,
        message: reason instanceof Error ? reason.message : 'Unable to verify your profile.',
      });
    });
    return () => { active = false; };
  }, [isAuthenticated, retry, role, user?.accessToken]);

  if (!isAuthenticated) return allowGuest ? <>{children}</> : <Navigate to="/login" replace state={{ from: location }} />;
  if (role !== 'CUSTOMER') return <Navigate to={role === 'FRANCHISE_ADMIN' ? '/franchise/dashboard' : role === 'SUPER_ADMIN' ? '/admin/dashboard' : '/login'} replace />;
  if (!profileStatus || profileStatus.token !== (user?.accessToken ?? '') || profileStatus.state === 'loading') {
    return <div className="grid min-h-[50vh] place-items-center px-5 text-center text-sm text-[var(--text-secondary)]">Checking your account details…</div>;
  }
  if (profileStatus.state === 'error') {
    return <div className="grid min-h-[50vh] place-items-center px-5">
      <div className="max-w-md text-center">
        <p role="alert" className="text-sm text-rose-700">{profileStatus.message}</p>
        <button type="button" onClick={() => setRetry((value) => value + 1)}
          className="mt-4 rounded-full bg-[var(--brand-green)] px-5 py-2 text-sm font-semibold text-white">Try again</button>
      </div>
    </div>;
  }
  if (profileStatus.required) return <Navigate to="/complete-profile" replace state={{ from: location }} />;
  return <>{children}</>;
}

function FranchiseRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, role } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) return <Navigate to="/franchise/login" replace state={{ from: location }} />;
  if (role !== 'FRANCHISE_ADMIN') return <Navigate to={role === 'CUSTOMER' ? '/' : role === 'SUPER_ADMIN' ? '/admin/dashboard' : '/franchise/login'} replace />;
  return <>{children}</>;
}

function SuperAdminRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, role } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) return <Navigate to="/admin/login" replace state={{ from: location }} />;
  if (role !== 'SUPER_ADMIN') return <Navigate to={role === 'CUSTOMER' ? '/' : role === 'FRANCHISE_ADMIN' ? '/franchise/dashboard' : '/admin/login'} replace />;
  return <>{children}</>;
}

function MaintenanceWebsiteGate({ children }: { children: React.ReactNode }) {
  const { status } = useMaintenance();
  const { role } = useAuth();
  const location = useLocation();
  const fullSystemMaintenance = status?.maintenanceActive
    && status.maintenanceType === 'FULL_SYSTEM'
    && (status.targetScope === 'ALL' || status.targetScope === 'WEB')
    && role !== 'SUPER_ADMIN'
    && location.pathname !== '/admin/login';

  if (fullSystemMaintenance) return <MaintenancePage />;
  return <>{children}</>;
}

function App() {
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [loading, setLoading] = useState(() => typeof window !== 'undefined' && window.location.pathname === '/');
  const [loadingTagline, setLoadingTagline] = useState<string | null>(null);
  const markReady = useCallback(() => setLoading(false), []);
  const updateTagline = useCallback((tagline: string | null) => setLoadingTagline(tagline), []);

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 400);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <HelmetProvider>
      <BrowserRouter>
        <MaintenanceWebsiteGate>
          <AuthExpirationHandler />
          <ScrollToTop />
          <div className="relative">
          <AnimatePresence>{loading ? <LuxuryLoader tagline={loadingTagline} /> : null}</AnimatePresence>
          <ScrollProgressBar />
          <AnimatePresence>
            {showBackToTop ? (
              <motion.button
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="back-to-top-button fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-[calc(1.25rem+env(safe-area-inset-right))] z-[120] grid h-12 w-12 place-items-center rounded-full border border-white/80 !bg-[#0B3470] !text-white shadow-lg shadow-blue-900/40 ring-2 ring-white/60"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                aria-label="Back to top"
              >
                <ArrowUp className="h-5 w-5" stroke="currentColor" strokeWidth={2.75} />
              </motion.button>
            ) : null}
          </AnimatePresence>
          <WhatsAppSupport />
          <Routes>
            <Route path="/" element={<RootEntry onReady={markReady} onTaglineChange={updateTagline} />} />
            <Route path="/shop" element={<ShopPage />} />
            <Route path="/products" element={<ShopPage />} />
            <Route path="/product/:id" element={<ProductDetailPage />} />
            <Route path="/products/:id" element={<ProductDetailPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/membership" element={<MembershipPage />} />
            <Route path="/membership/checkout" element={<MembershipCheckoutPage />} />
            <Route path="/offers" element={<OffersPage />} />
            <Route path="/referral" element={<CustomerRoute><ReferralPage /></CustomerRoute>} />
            <Route path="/franchise" element={<FranchisePage />} />
            <Route path="/franchise/apply" element={<FranchiseApplicationPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/faq" element={<OtherPages />} />
            <Route path="/privacy-policy" element={<FaqPage />} />
            <Route path="/terms" element={<FaqPage />} />
            <Route path="/shipping-policy" element={<FaqPage />} />
            <Route path="/return-policy" element={<FaqPage />} />
            <Route path="/login" element={<CustomerLoginPage />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="/complete-profile" element={<ProfileCompletionPage />} />
            <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
            <Route path="/reset-password" element={<AuthPage mode="forgot" />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<CustomerRoute allowGuest><CheckoutPage /></CustomerRoute>} />
            <Route path="/payment" element={<PaymentPage />} />
            <Route path="/delivery/batch/:token" element={<DeliveryBatchPage />} />
            <Route path="/virtual-try-on" element={<VirtualTryOnPage />} />
            <Route path="/prescription/:productId" element={<CustomerRoute><PrescriptionPage /></CustomerRoute>} />
            <Route path="/order-success" element={<CustomerRoute><OrderConfirmationPage /></CustomerRoute>} />
            <Route path="/orders/success" element={<CustomerRoute><OrderConfirmationPage /></CustomerRoute>} />
            <Route path="/order-tracking" element={<CustomerRoute><OrderTrackingPage /></CustomerRoute>} />
            <Route path="/orders/:id" element={<CustomerRoute><OrderTrackingPage /></CustomerRoute>} />
            <Route path="/after-sales" element={<AfterSalesPage />} />
            <Route path="/dashboard" element={<CustomerRoute><DashboardPage /></CustomerRoute>} />
            <Route path="/wallet" element={<CustomerRoute><WalletPage /></CustomerRoute>} />
            <Route path="/loyalty" element={<CustomerRoute><LoyaltyPage /></CustomerRoute>} />
            <Route path="/orders" element={<CustomerRoute><OrdersPage /></CustomerRoute>} />
            <Route path="/my-orders" element={<CustomerRoute><OrdersPage /></CustomerRoute>} />
            <Route path="/returns/new" element={<CustomerRoute><ReturnRequestPage /></CustomerRoute>} />
            <Route path="/returns" element={<CustomerRoute><CustomerReturnsPage /></CustomerRoute>} />
            <Route path="/wishlist" element={<CustomerRoute><WishlistPage /></CustomerRoute>} />
            <Route path="/account" element={<CustomerRoute><AccountPage /></CustomerRoute>} />
            <Route path="/profile" element={<CustomerRoute><AccountPage /></CustomerRoute>} />
            <Route path="/franchise/login" element={<FranchiseLoginPage />} />
            <Route path="/franchise/setup" element={<FranchiseSetupPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin/dashboard" element={<SuperAdminRoute><AdminDashboardPage /></SuperAdminRoute>} />
            <Route path="/admin/franchises" element={<SuperAdminRoute><FranchiseManagementPage /></SuperAdminRoute>} />
            <Route path="/admin/franchise-applications" element={<SuperAdminRoute><AdminFranchiseApplicationsPage /></SuperAdminRoute>} />
            <Route path="/admin/franchises/new" element={<SuperAdminRoute><AddFranchisePage /></SuperAdminRoute>} />
            <Route path="/admin/franchises/:id" element={<SuperAdminRoute><FranchiseDetailPage /></SuperAdminRoute>} />
            <Route path="/admin/franchises/:id/users" element={<SuperAdminRoute><FranchiseUsersPage /></SuperAdminRoute>} />
            <Route path="/admin/inventory" element={<SuperAdminRoute><SuperAdminInventoryPage /></SuperAdminRoute>} />
            <Route path="/admin/orders" element={<SuperAdminRoute><AdminOrdersPage /></SuperAdminRoute>} />
            <Route path="/admin/product-reviews" element={<SuperAdminRoute><AdminProductReviewsPage /></SuperAdminRoute>} />
            <Route path="/admin/sms-notifications" element={<SuperAdminRoute><AdminCustomerSmsPage /></SuperAdminRoute>} />
            <Route path="/admin/promotional-sms" element={<SuperAdminRoute><AdminPromotionalSmsPage /></SuperAdminRoute>} />
            <Route path="/admin/returns" element={<SuperAdminRoute><AdminReturnsPage /></SuperAdminRoute>} />
            <Route path="/admin/lenses" element={<SuperAdminRoute><AdminLensManagementPage /></SuperAdminRoute>} />
            <Route path="/admin/products" element={<SuperAdminRoute><SuperAdminProductsPage /></SuperAdminRoute>} />
            <Route path="/admin/products/new" element={<SuperAdminRoute><SuperAdminProductEditorPage create /></SuperAdminRoute>} />
            <Route path="/admin/products/:productId/edit" element={<SuperAdminRoute><SuperAdminProductEditorPage /></SuperAdminRoute>} />
            <Route path="/admin/categories" element={<SuperAdminRoute><MainCategoryManagementPage /></SuperAdminRoute>} />
            <Route path="/admin/customers" element={<SuperAdminRoute><AdminCustomersPage /></SuperAdminRoute>} />
            <Route path="/admin/offers" element={<SuperAdminRoute><AdminOffersPage /></SuperAdminRoute>} />
            <Route path="/admin/membership" element={<SuperAdminRoute><AdminMembershipPage /></SuperAdminRoute>} />
            <Route path="/admin/loyalty-settings" element={<SuperAdminRoute><AdminLoyaltySettingsPage /></SuperAdminRoute>} />
            <Route path="/admin/loyalty" element={<SuperAdminRoute><AdminLoyaltyReportsPage /></SuperAdminRoute>} />
            <Route path="/admin/reports" element={<SuperAdminRoute><ReportsPage scope="super-admin" /></SuperAdminRoute>} />
            <Route path="/admin/users" element={<SuperAdminRoute><SuperAdminUsersPage /></SuperAdminRoute>} />
            <Route path="/admin/profile" element={<SuperAdminRoute><SuperAdminProfilePage /></SuperAdminRoute>} />
            <Route path="/admin/settings" element={<SuperAdminRoute><SuperAdminSettingsPage /></SuperAdminRoute>} />
            <Route path="/admin/activity-logs" element={<SuperAdminRoute><AdminActivityLogsPage /></SuperAdminRoute>} />
            <Route path="/admin/maintenance" element={<SuperAdminRoute><AdminMaintenancePage /></SuperAdminRoute>} />
            <Route path="/admin/delivery-fees" element={<SuperAdminRoute><DeliveryFeeManagementPage /></SuperAdminRoute>} />
            <Route path="/admin/settings/gst" element={<SuperAdminRoute><SuperAdminGstSettingsPage /></SuperAdminRoute>} />
            <Route path="/admin/content" element={<SuperAdminRoute><HomepageBuilderPage /></SuperAdminRoute>} />
            <Route path="/franchise/dashboard" element={<FranchiseRoute><FranchiseDashboardPage /></FranchiseRoute>} />
            <Route path="/franchise/products" element={<FranchiseRoute><FranchiseProductsPage /></FranchiseRoute>} />
            <Route path="/franchise/products/new" element={<FranchiseRoute><Navigate to="/franchise/products" replace /></FranchiseRoute>} />
            <Route path="/franchise/orders" element={<FranchiseRoute><FranchiseOrdersPage /></FranchiseRoute>} />
            <Route path="/franchise/orders/:id" element={<FranchiseRoute><FranchiseOrderDetailPage /></FranchiseRoute>} />
            <Route path="/franchise/customers" element={<FranchiseRoute><FranchiseCustomersPage /></FranchiseRoute>} />
            <Route path="/franchise/inventory" element={<FranchiseRoute><FranchiseInventoryPage /></FranchiseRoute>} />
            <Route path="/franchise/reports" element={<FranchiseRoute><ReportsPage scope="franchise-admin" /></FranchiseRoute>} />
            <Route path="/franchise/profile" element={<FranchiseRoute><FranchiseProfilePage /></FranchiseRoute>} />
            <Route path="/stores" element={<StoreLocatorPage />} />
            <Route path="*" element={<OtherPages />} />
          </Routes>
          </div>
        </MaintenanceWebsiteGate>
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;
