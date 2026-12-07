import type { ComponentType } from "react";
import { createBrowserRouter, createRoutesFromElements, RouterProvider, Outlet, Route } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import Index from "./pages/Index";
import SignIn from "./pages/SignIn";
import AuthCallback from "./pages/AuthCallback";
import Edit from "./pages/Edit";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";
import PagePreview from "./pages/PagePreview";
import SectionPage from "./pages/SectionPage";
import NotFound from "./pages/NotFound";
import { ScrollManager } from "./components/public/ScrollManager";

import { queryClient } from "./lib/query-client";

// Keep the sizeable sample-page harness completely out of production builds.
// The compile-time DEV branch is removed before Rollup discovers the import.
const DEV_EDITOR_PREVIEW_PATH = "/src/pages/DevEditorPreview.tsx";
const devEditorPreviewRoute = import.meta.env.DEV
  ? <Route
      path="/dev/editor"
      lazy={() => import(/* @vite-ignore */ DEV_EDITOR_PREVIEW_PATH)
        .then((module: { default: ComponentType }) => ({ Component: module.default }))}
    />
  : null;
// Dev-only harness for the published app's management screen (wristband scanner).
const DEV_MANAGE_PREVIEW_PATH = "/src/pages/DevManagePreview.tsx";
const devManagePreviewRoute = import.meta.env.DEV
  ? <Route
      path="/dev/manage"
      lazy={() => import(/* @vite-ignore */ DEV_MANAGE_PREVIEW_PATH)
        .then((module: { default: ComponentType }) => ({ Component: module.default }))}
    />
  : null;

// Dev-only harness for the published app's home screen (Notifications inbox, banners, reminders).
const DEV_APP_PREVIEW_PATH = "/src/pages/DevAppPreview.tsx";
const devAppPreviewRoute = import.meta.env.DEV
  ? <Route
      path="/dev/app"
      lazy={() => import(/* @vite-ignore */ DEV_APP_PREVIEW_PATH)
        .then((module: { default: ComponentType }) => ({ Component: module.default }))}
    />
  : null;

// Dev-only harness for the published app's standalone podium page (big-screen reveal).
const DEV_PODIUM_PREVIEW_PATH = "/src/pages/DevPodiumPreview.tsx";
const devPodiumPreviewRoute = import.meta.env.DEV
  ? <Route
      path="/dev/podium"
      lazy={() => import(/* @vite-ignore */ DEV_PODIUM_PREVIEW_PATH)
        .then((module: { default: ComponentType }) => ({ Component: module.default }))}
    />
  : null;

const router = createBrowserRouter(createRoutesFromElements(
  <Route element={<><Toaster /><ScrollManager /><Outlet /></>}>
        <Route path="/" element={<Index />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        {/* Opened only while someone connects an app (Claude) to their account: its own chunk. */}
        <Route
          path="/oauth/consent"
          lazy={() => import("./pages/OAuthConsent").then((module) => ({ Component: module.default }))}
        />
        <Route path="/edit" element={<Edit />} />
        <Route path="/edit/:pageId" element={<Edit />} />
        {devEditorPreviewRoute}
        {devManagePreviewRoute}
        {devAppPreviewRoute}
        {devPodiumPreviewRoute}
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:slug" element={<BlogPost />} />
        <Route path="/p/:slug" element={<PagePreview />} />
        <Route path="/:slug" element={<SectionPage />} />
        <Route path="*" element={<NotFound />} />
  </Route>
));

function App() {
  return <QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>;
}

export default App;
