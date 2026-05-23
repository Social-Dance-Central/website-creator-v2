import { BrowserRouter, Routes, Route } from "react-router";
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

function App() {
  return (
    <BrowserRouter>
      <Toaster />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/sign-in" element={<SignIn />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/edit" element={<Edit />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:slug" element={<BlogPost />} />
        <Route path="/p/:slug" element={<PagePreview />} />
        <Route path="/:slug" element={<SectionPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
