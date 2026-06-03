/* Authentication context.Holds only the auth-related state (the logged-in user 
** and whether the admin 2FA step was completed) and the methods to change it.
*/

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

  // True until the first session check has finished, to avoid a flash of the
  // login page on protected routes during the initial load.
  const [loading, setLoading] = useState(true);

  const navigate = useNavigate();

  // Check the existing session ONCE, when the app is mounted.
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
  // Navigation is NOT done here: the /login page re-renders and decides where
  // to go (admin choice, or straight to the map) based on the new state.
  const login = async (credentials) => {
    const user = await API.logIn(credentials);
    setUser(user);
    setLoggedIn(true);
    setLoggedInTotp(false);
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
    } catch (e) {
      // Ignore errors, we want to log out locally even if the server call fails.
    } finally { // Always clear the state and navigate to login, even if the server call fails.
      setUser(null);
      setLoggedIn(false);
      setLoggedInTotp(false);
      navigate('/login');
    }
  };

  const value = { user, loggedIn, loggedInTotp, loading, login, logout, verifyTotp };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// Hook used by the components to read/act on the auth state.
function useAuth() {
  return useContext(AuthContext);
}

export { AuthProvider, useAuth };
