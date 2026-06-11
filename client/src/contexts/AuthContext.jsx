import { createContext, useContext, useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import API from '../API';

const AuthContext = createContext(null);

function AuthProvider({ children }) {
  // The logged-in user: { id, username, isAdmin, canDoTotp, isTotp } or null.
  const [user, setUser] = useState(null);

  // Whether a user is authenticated.
  const [loggedIn, setLoggedIn] = useState(false);

  // Whether the admin (only) has also completed the TOTP step.
  const [loggedInTotp, setLoggedInTotp] = useState(false);

  const [loading, setLoading] = useState(true);

  // Set when a 401 dropped an active session, to let the login page explain why
  // the user landed there.
  const [sessionExpired, setSessionExpired] = useState(false);

  const navigate = useNavigate();

  // If an API call reports 401 while the user is logged in, the session was lost.
  useEffect(() => {
    API.setUnauthorizedHandler(() => {
      if (loggedIn) {
        setUser(null);
        setLoggedIn(false);
        setLoggedInTotp(false);
        setSessionExpired(true);
        navigate('/login');
      }
    });
    return () => API.setUnauthorizedHandler(null);
  }, [loggedIn, navigate]);

  // Check the existing session when the app is mounted.
  useEffect(() => {
    let isActive = true;
    API.getUserInfo()
      .then((u) => {
        setUser(u);
        setLoggedIn(true);
        setLoggedInTotp(!!u.isTotp);
      })
      .catch(() => {
        // No session or session expired. Nothing to do, the user will see the login page.
      })
      .finally(() => {
        if (isActive) setLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, []);

  // Log in. Throws on failure so the form can show the error.
  const login = async (credentials) => {
    const user = await API.logIn(credentials);
    setUser(user);
    setLoggedIn(true);
    setLoggedInTotp(false);
    setSessionExpired(false); // For a fresh login it's not set.
    return user;
  };

  // Complete the second factor. Throws on failure so the form can show it.
  const verifyTotp = async (code) => {
    await API.logInTotp(code);
    setLoggedInTotp(true);
    setUser((prev) => (prev ? { ...prev, isTotp: true } : prev));
  };

  // Log out and go back to the login page.
  const logout = async () => {
    try {
      await API.logOut();
    } catch {
      // Ignore errors, we want to log out the user anyway.
    } finally { // Always clear the state and navigate to login, even if the server call fails.
      setUser(null);
      setLoggedIn(false);
      setLoggedInTotp(false);
      navigate('/login');
    }
  };

  const value = {
    user, loggedIn, loggedInTotp, loading, login, logout, verifyTotp,
    sessionExpired, dismissSessionExpired: () => setSessionExpired(false),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Hook used by the components to access the auth state.
function useAuth() {
  return useContext(AuthContext);
}

export { AuthProvider, useAuth };
