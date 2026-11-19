import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { RootLayout } from './layouts/RootLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { ScrollToTop } from './components/shared/ScrollToTop';
import { ToastProvider } from './components/ui/Toast';

// Customer Route Pages
import { HomePage } from './features/home/HomePage';
import { GamesPage } from './pages/GamesPage';
import { PricingPage } from './pages/PricingPage';
import { FoodPage } from './pages/FoodPage';
import { TournamentsPage } from './pages/TournamentsPage';
import { RewardsPage } from './pages/RewardsPage';
import { MembershipPage } from './pages/MembershipPage';
import { EventsPage } from './pages/EventsPage';
import { GalleryPage } from './pages/GalleryPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { BookPage } from './pages/BookPage';
import { StaffCheckInPage } from './pages/StaffCheckInPage';
import { CustomerAccountPage } from './pages/account/CustomerAccountPage';
import { CustomerRouteGuard } from './components/auth/CustomerRouteGuard';
import { AdminRouteGuard } from './components/admin/AdminRouteGuard';
import { KitchenPage } from './pages/KitchenPage';
import { NotFoundPage } from './pages/NotFoundPage';

// Admin Operational Module Pages
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminBookingsPage } from './pages/admin/AdminBookingsPage';
import { AdminPosPage } from './pages/admin/AdminPosPage';
import { AdminClosingPage } from './pages/admin/AdminClosingPage';
import { AdminStationsPage } from './pages/admin/AdminStationsPage';
import { AdminPricingPage } from './pages/admin/AdminPricingPage';
import { AdminMenuPage } from './pages/admin/AdminMenuPage';
import { AdminKitchenPage } from './pages/admin/AdminKitchenPage';
import { AdminGamesPage } from './pages/admin/AdminGamesPage';
import { AdminRewardsPage } from './pages/admin/AdminRewardsPage';
import { AdminOffersPage } from './pages/admin/AdminOffersPage';
import { AdminMembershipsPage } from './pages/admin/AdminMembershipsPage';
import { AdminReferralsPage } from './pages/admin/AdminReferralsPage';
import { AdminTournamentsPage } from './pages/admin/AdminTournamentsPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { AdminAuditPage } from './pages/admin/AdminAuditPage';
import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <ScrollToTop />
        <Routes>
          {/* Customer Public Experience */}
          <Route path="/" element={<RootLayout />}>
            <Route index element={<HomePage />} />
            <Route path="games" element={<GamesPage />} />
            <Route path="pricing" element={<PricingPage />} />
            <Route path="food" element={<FoodPage />} />
            <Route path="tournaments" element={<TournamentsPage />} />
            <Route path="rewards" element={<RewardsPage />} />
            <Route path="membership" element={<MembershipPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="gallery" element={<GalleryPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="book" element={<BookPage />} />
            <Route
              path="account"
              element={
                <CustomerRouteGuard>
                  <CustomerAccountPage />
                </CustomerRouteGuard>
              }
            />
            <Route path="staff/checkin" element={<StaffCheckInPage />} />
            <Route path="checkin" element={<StaffCheckInPage />} />
            <Route path="kitchen" element={<KitchenPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Business Control Center & Operations Shell */}
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboardPage />} />
            <Route path="bookings" element={<AdminBookingsPage />} />
            <Route path="pos" element={<AdminPosPage />} />
            <Route path="closing" element={<AdminClosingPage />} />
            <Route path="analytics" element={<AdminAnalyticsPage />} />
            <Route
              path="stations"
              element={
                <AdminRouteGuard requiredRoles={['staff', 'manager', 'admin', 'owner']}>
                  <AdminStationsPage />
                </AdminRouteGuard>
              }
            />
            <Route path="pricing" element={<AdminPricingPage />} />
            <Route path="menu" element={<AdminMenuPage />} />
            <Route path="kitchen" element={<AdminKitchenPage />} />
            <Route path="games" element={<AdminGamesPage />} />
            <Route path="rewards" element={<AdminRewardsPage />} />
            <Route path="offers" element={<AdminOffersPage />} />
            <Route path="memberships" element={<AdminMembershipsPage />} />
            <Route path="referrals" element={<AdminReferralsPage />} />
            <Route path="tournaments" element={<AdminTournamentsPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
            <Route path="audit" element={<AdminAuditPage />} />
          </Route>
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
