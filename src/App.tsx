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
import DevEditorPreview from "./pages/DevEditorPreview";
import { ScrollManager } from "./components/public/ScrollManager";

import { queryClient } from "./lib/query-client";

const router = createBrowserRouter(createRoutesFromElements(
  <Route element={<><Toaster /><ScrollManager /><Outlet /></>}>
        <Route path="/" element={<Index />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/edit" element={<Edit />} />
        <Route path="/edit/:pageId" element={<Edit />} />
        {import.meta.env.DEV && (
          <Route path="/dev/editor" element={<DevEditorPreview />} />
        )}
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
