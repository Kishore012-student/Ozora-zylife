import React, { Suspense, lazy } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { SiteProvider } from './site.jsx';
import { RequirementProvider } from './components/RequirementContext.jsx';
import RequirementTray from './components/RequirementTray.jsx';
import PharmacyModal from './components/PharmacyModal.jsx';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';

const Products = lazy(() => import('./pages/Products.jsx'));
const ProductDetail = lazy(() => import('./pages/ProductDetail.jsx'));
const About = lazy(() => import('./pages/About.jsx'));
const Quality = lazy(() => import('./pages/Quality.jsx'));
const Certifications = lazy(() => import('./pages/Certifications.jsx'));
const Contact = lazy(() => import('./pages/Contact.jsx'));
const Legal = lazy(() => import('./pages/Legal.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));

export default function App() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin')) {
    return (
      <Suspense fallback={<div className="adm-boot">Loading admin…</div>}>
        <Routes><Route path="/admin/*" element={<AdminApp />} /></Routes>
      </Suspense>
    );
  }
  return (
    <SiteProvider>
      <RequirementProvider>
        <Layout>
          <Suspense fallback={<div style={{ minHeight: '60vh' }} />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/about" element={<About />} />
              <Route path="/products" element={<Products />} />
              <Route path="/products/:slug" element={<ProductDetail />} />
              <Route path="/quality" element={<Quality />} />
              <Route path="/certifications" element={<Certifications />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/privacy" element={<Legal doc="privacy" />} />
              <Route path="/terms" element={<Legal doc="terms" />} />
              <Route path="/disclaimer" element={<Legal doc="disclaimer" />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </Layout>
        <RequirementTray />
        <PharmacyModal />
      </RequirementProvider>
    </SiteProvider>
  );
}
