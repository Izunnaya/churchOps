import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "@/layouts/layout";
import OwnerLayout from "@/owner/OwnerLayout";
import AddChurchPage from "@/owner/pages/AddChurchPage";
import ChurchDetailPage from "@/owner/pages/ChurchDetailPage";
import ChurchesPage from "@/owner/pages/ChurchesPage";
import ConnectWhatsAppPage from "@/owner/pages/ConnectWhatsAppPage";
import FailedMessagesPage from "@/owner/pages/FailedMessagesPage";
import LoginSentPage from "@/owner/pages/LoginSentPage";
import NotificationsPage from "@/owner/pages/NotificationsPage";
import WhatsAppHealthPage from "@/owner/pages/WhatsAppHealthPage";
import ProtectedRoute from "@/components/ProtectedRoute";
import HomePage from "@/pages/HomePage";
import SignInPage from "@/pages/SignInPage";
import OfferingEntryPage from "@/pages/OfferingEntryPage";
import OfferingEntryPreviewPage from "@/pages/OfferingEntryPreviewPage";
import ThemeCheckPage from "@/pages/ThemeCheckPage";

/*
  Every route in the app, in one file.

  Offering Entry takes an offering id because an offering belongs to a service
  that already exists; nothing here creates one. Offering History (TRE-003) is
  the screen that lists them and links in. Until it exists the Treasurer's home
  lists them instead, so the route is reachable without typing an address.

  The root is now the signed-in home; the theme check moved to /theme and goes
  when the history screen takes its place. No catch-all is declared yet: the
  unavailable page (state U1) is its own frame, H04 in v1 and N3 in v2, and
  inventing it here would be inventing copy for a state nobody has designed.
*/
const AppRoutes = () => {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/*
          Sign-in sits inside the layout but outside the gate: it is the one
          screen a signed-out person is meant to reach. Everything under
          ProtectedRoute waits for the server to say who the caller is.
        */}
        <Route path="/sign-in" element={<SignInPage />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/offerings/:offeringId" element={<OfferingEntryPage />} />
        </Route>

        {/*
          The theme check and the design preview are development screens with
          no church data in them, so they stay reachable without a session.
        */}
        <Route path="/theme" element={<ThemeCheckPage />} />
        <Route
          path="/preview/offering-entry"
          element={<Navigate to="/preview/offering-entry/preview-offering" replace />}
        />
        <Route
          path="/preview/offering-entry/:offeringId"
          element={<OfferingEntryPreviewPage />}
        />
      </Route>

      {/*
        The platform owner. Its own shell, outside the church layout and
        outside ProtectedRoute: the owner belongs to no church, so a church
        session is the wrong thing to gate it with. Sign-in for this role is
        a later slice; the screens run on invented data held in the browser.
      */}
      <Route path="/owner" element={<OwnerLayout />}>
        <Route index element={<ChurchesPage />} />
        <Route path="churches/new" element={<AddChurchPage />} />
        <Route path="churches/:churchId" element={<ChurchDetailPage />} />
        <Route path="churches/:churchId/connect" element={<ConnectWhatsAppPage />} />
        <Route path="churches/:churchId/login-sent" element={<LoginSentPage />} />
        <Route path="whatsapp" element={<WhatsAppHealthPage />} />
        <Route path="whatsapp/failed" element={<FailedMessagesPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
      </Route>
    </Routes>
  );
};

export default AppRoutes;
