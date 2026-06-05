import { Navbar, Nav, Container, Button } from 'react-bootstrap';
import { Link, NavLink } from 'react-router';
import { useAuth } from '../contexts/AuthContext';
import { LoginButton, LogoutButton } from './Auth';

/* The navigation bar, shown on all pages except the login page. It adapts to the user's
   authentication state. */
function Navigation() {
  const { user, loggedIn, loggedInTotp } = useAuth();

  return (
      <Navbar expand="md" bg="dark" data-bs-theme="dark" className="mb-4">
        <Container fluid>
          <Navbar.Brand as={Link} to="/" className="me-5">
            <i className="bi bi-bank me-2" />
            Theatre Booking
          </Navbar.Brand>

          <Navbar.Toggle />
          <Navbar.Collapse> {/* Expand="md", Toggle and Collapse for responsive design */ }

            <Nav className="mx-auto">

              <Nav.Link as={NavLink} to="/" end>
                <i className="bi bi-grid-3x3-gap-fill me-2" />
                Map
              </Nav.Link>

              {/* An acting admin manages other users' reservations via "All Reservations",
                  not their own, so the "My Reservations" entry is hidden for them. */}
              {loggedIn && !(user?.isAdmin && loggedInTotp) &&
                <Nav.Link as={NavLink} to="/reservations" end>
                  <i className="bi bi-ticket-perforated-fill me-2" />
                  My Reservations
                </Nav.Link>
              }

              {loggedIn && user?.isAdmin && loggedInTotp &&
                <Nav.Link as={NavLink} to="/reservations/all">
                  <i className="bi bi-inboxes-fill me-2" />
                  All Reservations
                </Nav.Link>
              }
            </Nav>

            <Nav className="align-items-md-center">
              {loggedIn &&
                <Navbar.Text className="me-4">
                  Welcome, <strong>{user.username}</strong>
                  {user.isAdmin && loggedInTotp ? (
                    <i
                      className="bi bi-lock-fill text-warning ms-2"
                      title="Admin verified with 2FA"
                    />
                  ) : (
                    <i
                      className="bi bi-person-fill text-secondary ms-2"
                      title="Standard user"
                    />
                  )}
                </Navbar.Text>
              }
              {loggedIn ? (
                <LogoutButton />
              ) : (
                <LoginButton />
              )}
            </Nav>
          </Navbar.Collapse>
        </Container>
      </Navbar>
  )
}

export default Navigation;