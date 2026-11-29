import { SidebarProvider, useSidebar } from "../context/SidebarContext";
import { Suspense } from "react";
import { Outlet } from "react-router";
import PageLoader from "../components/common/PageLoader";
import AppHeader from "./AppHeader";
import Backdrop from "./Backdrop";
import AppSidebar from "./AppSidebar";

const LayoutContent: React.FC = () => {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();

  // Sidebar floats: top-4 bottom-4 left-4, width 260/90
  // Content should also float with same bottom gap + small right gap
  return (
    <div className="min-h-screen relative bg-white dark:bg-gray-950">
      {/* Cityscape background: dark mode only. Light mode is a plain light (white) theme. */}
      <div
        className="fixed inset-0 z-0 hidden bg-cover bg-center bg-no-repeat dark:block"
        style={{
          backgroundImage:
             "url('https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=2070&auto=format&fit=crop')",
        }}
      >
       <div className="absolute inset-0 bg-black/55" />
      </div>

      {/* Sidebar + Backdrop */}
      <div className="relative z-40">
        <AppSidebar />
        <Backdrop />
      </div>

      {/* Main content */}
      <div
        className={`relative z-10 flex-1 transition-all duration-300 ease-in-out min-h-screen
          ${isExpanded || isHovered ? "lg:ml-[292px]" : "lg:ml-[122px]"}
          ${isMobileOpen ? "ml-0" : ""}
        `}
      >
        {/* Header scrolls with page */}
        <AppHeader />

        {/*
          White content sheet — floats like the sidebar:
          - bottom gap (mb-4) so it lifts off the bottom edge
          - right gap (mr-3 / mr-4) so width is not full-bleed on the right
          - rounded on all sides
        */}
        <div className="relative -mt-2 mb-4 mr-3 sm:mr-4">
          <div className="bg-white backdrop-blur-sm rounded-[24px] min-h-[calc(100vh-180px)] shadow-[0_8px_30px_rgba(0,0,0,0.06)] border border-slate-200/70 dark:bg-gray-900/95 dark:border-white/10">
            <div className="w-full px-4 sm:px-5 md:px-6 lg:px-8 py-6 md:py-8">
              <Suspense fallback={<PageLoader inline />}>
                <Outlet />
              </Suspense>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const AppLayout: React.FC = () => {
  return (
    <SidebarProvider>
      <LayoutContent />
    </SidebarProvider>
  );
};

export default AppLayout;
