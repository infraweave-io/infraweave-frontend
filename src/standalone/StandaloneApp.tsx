import React, { useState, useEffect } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import {
  CssBaseline,
  Drawer,
  Divider,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Box,
  Toolbar,
  CircularProgress,
  Typography,
  useTheme,
} from '@mui/material';
import HomeIcon from '@mui/icons-material/Home';
import DeploymentIcon from '@mui/icons-material/Rocket';
import StackIcon from '@mui/icons-material/Layers';
import ModuleIcon from '@mui/icons-material/Extension';
import PolicyIcon from '@mui/icons-material/Policy';
import ProjectIcon from '@mui/icons-material/Folder';
import ProviderIcon from '@mui/icons-material/Cloud';
import InsightsIcon from '@mui/icons-material/Insights';
import PaidOutlinedIcon from '@mui/icons-material/PaidOutlined';
import { ConfigProvider } from '../contexts/ConfigContext';
import { useConfig } from '../hooks/useConfig';
import { ThemeProviderWrapper } from '../contexts/ThemeContext';
import { Env } from '../utils/env';
import { StandaloneAppBar } from './components/ComponentAdapter';
import { PageTransition } from './components/PageTransition';
import { AiAssistantOverlay } from '../shared/components/AiAssistantOverlay';
import { recordVisit } from '../utils/visitHistory';

// Lazy-loaded route components for code splitting
const LoginPage = React.lazy(() =>
  import('../features/auth/login/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const OAuthCallback = React.lazy(() =>
  import('../features/auth/oauth-callback/OAuthCallback').then((m) => ({
    default: m.OAuthCallback,
  })),
);
const TerraformFlow = React.lazy(() =>
  import('../features/graph/TofuGraph/TerraformFlow').then((m) => ({ default: m.TerraformFlow })),
);
const RootPage = React.lazy(() =>
  import('../features/root/RootPage/RootPage').then((m) => ({ default: m.RootPage })),
);
const DeploymentPage = React.lazy(() =>
  import('../features/deployments/detail/DeploymentPage').then((m) => ({
    default: m.DeploymentPage,
  })),
);
const ModulePage = React.lazy(() =>
  import('../features/modules/detail/ModulePage').then((m) => ({ default: m.ModulePage })),
);
const StackPage = React.lazy(() =>
  import('../features/stacks/detail/StackPage').then((m) => ({ default: m.StackPage })),
);
const PolicyPage = React.lazy(() =>
  import('../features/policies/detail/PolicyPage').then((m) => ({ default: m.PolicyPage })),
);
const ProviderPage = React.lazy(() =>
  import('../features/providers/detail/ProviderPage').then((m) => ({ default: m.ProviderPage })),
);
import { SelectedProvidersProvider } from '../features/root/RootPage/SelectedProvidersContext';
import { SelectedProjectsProvider } from '../features/root/RootPage/SelectedProjectsContext';

const drawerWidth = 232;
const appBarHeight = 56;

const mainNavItems = [
  { label: 'Overview', path: '/infraweave/overview', icon: <HomeIcon /> },
  { label: 'Deployments', path: '/infraweave/deployments', icon: <DeploymentIcon /> },
  { label: 'Stacks', path: '/infraweave/stacks', icon: <StackIcon /> },
  { label: 'Modules', path: '/infraweave/modules', icon: <ModuleIcon /> },
  { label: 'Providers', path: '/infraweave/providers', icon: <ProviderIcon /> },
  { label: 'Policies', path: '/infraweave/policies', icon: <PolicyIcon /> },
  { label: 'Projects', path: '/infraweave/projects', icon: <ProjectIcon /> },
];

const analyticsNavItems = [
  { label: 'Adoption & Health', path: '/infraweave/adoption-health', icon: <InsightsIcon /> },
  { label: 'Cost', path: '/infraweave/cost', icon: <PaidOutlinedIcon /> },
];

const navSections = [
  { label: 'Infrastructure', items: mainNavItems },
  { label: 'Analytics', items: analyticsNavItems },
];

/** Keeps the query and hash, which hold a usage page's selection and filters. */
const LegacyObservabilityRedirect = () => {
  const { view } = useParams<{ view: string }>();
  const { search, hash } = useLocation();
  return (
    <Navigate
      to={{ pathname: `/infraweave/adoption-health${view ? `/${view}` : ''}`, search, hash }}
      replace
    />
  );
};

const NavigationDrawer: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const theme = useTheme();

  const isSelected = (path: string) => location.pathname.startsWith(path);

  const navItemSx = (selected: boolean) => ({
    borderRadius: 1,
    mx: 0.75,
    mb: 0.125,
    minHeight: 32,
    px: 1.25,
    '&.Mui-selected': {
      color: theme.palette.primary.main,
      '& .MuiListItemIcon-root': { color: theme.palette.primary.main },
    },
    '& .MuiListItemIcon-root': {
      color: selected ? theme.palette.primary.main : theme.palette.text.secondary,
    },
  });

  return (
    <Drawer
      variant="permanent"
      sx={{
        width: drawerWidth,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: drawerWidth,
          boxSizing: 'border-box',
        },
      }}
    >
      <Toolbar />
      <Box sx={{ overflow: 'auto', flex: 1, pt: 1.5 }}>
        {navSections.map((section, index) => (
          <React.Fragment key={section.label}>
            {index > 0 && <Divider sx={{ my: 1.5, mx: 2 }} />}
            <Typography
              variant="overline"
              component="div"
              sx={{ px: 2, pb: 0.75, color: 'text.secondary', display: 'block' }}
            >
              {section.label}
            </Typography>
            <List disablePadding>
              {section.items.map((item) => (
                <ListItem key={item.path} disablePadding>
                  <ListItemButton
                    selected={isSelected(item.path)}
                    onClick={() => navigate(item.path)}
                    sx={navItemSx(isSelected(item.path))}
                  >
                    <ListItemIcon sx={{ minWidth: 30 }}>
                      {React.cloneElement(item.icon, { sx: { fontSize: '1.05rem' } })}
                    </ListItemIcon>
                    <ListItemText
                      primary={item.label}
                      primaryTypographyProps={{
                        fontSize: '0.8125rem',
                        fontWeight: isSelected(item.path) ? 600 : 450,
                      }}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          </React.Fragment>
        ))}
      </Box>
    </Drawer>
  );
};

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const main = document.querySelector('main');
    if (main) {
      main.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
};

/** Mounted once around the routes, so every page the user opens is remembered. */
const RecordVisits: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    recordVisit(pathname);
  }, [pathname]);
  return null;
};

const GraphWrapper = () => {
  const config = useConfig();
  // `file` is an API path, never a full URL, so a link can't point the fetch at another host.
  const file = new URLSearchParams(window.location.search).get('file');
  const dataUrl = file && /^\/?api\//.test(file) ? config.getApiUrl(file) : undefined;
  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex' }}>
      <TerraformFlow dataUrl={dataUrl} fetcher={config.fetch} />
    </div>
  );
};

export interface StandaloneAppProps {
  /**
   * Backend base URL for API calls
   * Defaults to REACT_APP_BACKEND_URL env var or http://localhost:7007
   */
  backendBaseUrl?: string;

  /**
   * Optional app title
   */
  title?: string;
}

/**
 * Standalone InfraWeave Application
 *
 * This component provides a standalone version of the InfraWeave plugin
 * that can run outside of Backstage.
 */
export const StandaloneApp: React.FC<StandaloneAppProps> = ({
  backendBaseUrl,
  title = 'InfraWeave',
}) => {
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Set the standalone mode flag and check authentication
  useEffect(() => {
    (window as any).__INFRAWEAVE_STANDALONE__ = true;

    const checkAuth = async () => {
      // Check if authentication is disabled via environment variable
      const isAuthDisabled = Env.AUTH_DISABLED;

      if (isAuthDisabled) {
        // ensure a dummy token exists so downstream code doesn't crash if it just checks for existence
        if (!localStorage.getItem('auth_token')) {
          localStorage.setItem('auth_token', 'disabled_auth_dummy_token');
        }
        setAuthenticated(true);
        setCheckingAuth(false);
        return;
      }

      const token = localStorage.getItem('auth_token');
      setAuthenticated(!!token);
      setCheckingAuth(false);
    };
    checkAuth();
  }, []);

  const handleLoginSuccess = () => {
    setAuthenticated(true);
  };

  if (checkingAuth) {
    return (
      <Box
        sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}
      >
        <CircularProgress />
      </Box>
    );
  }

  // Always render Router so callback route is accessible before auth
  return (
    <ThemeProviderWrapper>
      <CssBaseline />
      <Router>
        <React.Suspense
          fallback={
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                height: '100vh',
              }}
            >
              <CircularProgress />
            </Box>
          }
        >
          <Routes>
            {/* OAuth callback routes - MUST be before authentication check */}
            <Route path="/callback" element={<OAuthCallback />} />
            <Route path="/auth/callback" element={<OAuthCallback />} />
            {/* Where the IdP returns after sign-out (a registered Cognito sign-out URL) */}
            <Route path="/logout" element={<Navigate to="/" replace />} />

            {/* Login route if not authenticated */}
            {!authenticated ? (
              <Route path="*" element={<LoginPage onLoginSuccess={handleLoginSuccess} />} />
            ) : (
              <>
                {/* Standalone Graph Route (No Layout) */}
                <Route
                  path="/graph"
                  element={
                    <ConfigProvider isStandalone backendBaseUrl={backendBaseUrl}>
                      <GraphWrapper />
                    </ConfigProvider>
                  }
                />
                {/* All other routes require authentication and layout */}
                <Route
                  path="*"
                  element={
                    <ConfigProvider isStandalone backendBaseUrl={backendBaseUrl}>
                      <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
                        <CssBaseline />
                        <StandaloneAppBar title={title} />
                        <NavigationDrawer />
                        <Box
                          component="main"
                          sx={{
                            flexGrow: 1,
                            px: 3,
                            py: 2.5,
                            width: { md: `calc(100% - ${drawerWidth}px)` },
                            mt: `${appBarHeight}px`,
                            overflowY: 'auto',
                            height: `calc(100vh - ${appBarHeight}px)`,
                          }}
                        >
                          <SelectedProvidersProvider>
                            <SelectedProjectsProvider>
                              <ScrollToTop />
                              <RecordVisits />
                              <PageTransition>
                                <Routes>
                                  {/* Main tabs handled by RootPage */}
                                  <Route path="/infraweave/:tab" element={<RootPage />} />
                                  <Route
                                    path="/infraweave/adoption-health/:view"
                                    element={<RootPage />}
                                  />
                                  {/* Redirects for old Observability links. */}
                                  <Route
                                    path="/infraweave/observability"
                                    element={<LegacyObservabilityRedirect />}
                                  />
                                  <Route
                                    path="/infraweave/observability/:view"
                                    element={<LegacyObservabilityRedirect />}
                                  />

                                  {/* Deployment detail route - with optional tab */}
                                  <Route
                                    path="/infraweave/deployment/:project/:region/:environment/:deploymentId/:tab"
                                    element={<DeploymentPage />}
                                  />
                                  <Route
                                    path="/infraweave/deployment/:project/:region/:environment/:deploymentId"
                                    element={<DeploymentPage />}
                                  />

                                  {/* Module detail route - includes track parameter */}
                                  <Route
                                    path="/infraweave/module/:track/:moduleName/:moduleVersion"
                                    element={<ModulePage />}
                                  />

                                  {/* Stack detail route - includes track parameter */}
                                  <Route
                                    path="/infraweave/stack/:track/:stackName/:stackVersion"
                                    element={<StackPage />}
                                  />

                                  {/* Policy detail route - includes environment parameter */}
                                  <Route
                                    path="/infraweave/policy/:environment/:policyName/:policyVersion"
                                    element={<PolicyPage />}
                                  />

                                  {/* Provider detail route - includes track parameter */}
                                  <Route
                                    path="/infraweave/provider/:track/:providerName/:providerVersion"
                                    element={<ProviderPage />}
                                  />

                                  {/* Default redirect */}
                                  <Route
                                    path="/"
                                    element={<Navigate to="/infraweave/overview" replace />}
                                  />
                                  <Route
                                    path="*"
                                    element={<Navigate to="/infraweave/overview" replace />}
                                  />
                                </Routes>
                              </PageTransition>
                              <AiAssistantOverlay />
                            </SelectedProjectsProvider>
                          </SelectedProvidersProvider>
                        </Box>
                      </Box>
                    </ConfigProvider>
                  }
                />
              </>
            )}
          </Routes>
        </React.Suspense>
      </Router>
    </ThemeProviderWrapper>
  );
};

export default StandaloneApp;
