
import { useState, useEffect, useRef } from "react";

import SetupIntro from "../pages/SetupIntro";
import OnboardingWizard from "../pages/OnboardingWizard";
import Login from "../pages/Login";

import { supabase } from "../lib/supabase";

import {
  FileText,
  BriefcaseBusiness,
  Code2,
  ArrowDown,
  Sparkles,
  LogOut,
} from "lucide-react";

import "../index.css";

// ======================================
// PIP MASCOT
// ======================================

function PipMascot() {
  return (
    <div className="mascot-wrap">
      <div className="mascot-glow" />

      <div className="antenna">
        <span />
      </div>

      <div className="mascot">
        <div className="eyes">
          <span />
          <span />
        </div>

        <div className="cheeks">
          <span />
          <span />
        </div>

        <div className="smile" />
      </div>
    </div>
  );
}

// ======================================
// FLOATING CARDS
// ======================================

function FloatingCard({
  className,
  eyebrow,
  heading,
  children,
}) {
  return (
    <div className={`floating-card ${className}`}>
      <span className="card-eyebrow">{eyebrow}</span>

      <h3>{heading}</h3>

      <div className="card-description">
        {children}
      </div>
    </div>
  );
}

// ======================================
// MAIN APPLICATION
// ======================================

function App() {

  // AUTHENTICATION STATES

  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // SCREEN STATES

  const [showSetup, setShowSetup] = useState(false);
  const [showWizard, setShowWizard] = useState(false);

  // PROFILE STATE

  const [studentProfile, setStudentProfile] = useState(null);

  // CHAT STATES

  const [chatOpen, setChatOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  // Prevent duplicate profile loading during auth events.
  const setupFlowRef = useRef(false);

  // ======================================
  // LOAD SAVED USER PROFILE
  // ======================================

  function loadUserProfile(currentUser) {
    try {
      const savedProfile = localStorage.getItem(
        `piplineProfile_${currentUser.id}`
      );

      const profile = savedProfile
        ? JSON.parse(savedProfile)
        : null;

      setStudentProfile(profile);
      setShowSetup(!profile);
      setShowWizard(false);

    } catch (error) {
      console.error("Profile loading error:", error);

      setStudentProfile(null);
      setShowSetup(true);
      setShowWizard(false);
    }
  }

  // ======================================
  // GOOGLE AUTHENTICATION
  // ======================================

  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event, session) => {

        if (!mounted) return;

        const currentUser = session?.user ?? null;

        setUser(currentUser);

        // USER LOGGED OUT

        if (!currentUser) {
          setupFlowRef.current = false;

          setStudentProfile(null);
          setShowSetup(false);
          setShowWizard(false);
          setAuthLoading(false);

          return;
        }

        // INITIAL SESSION OR GOOGLE SIGN-IN

        if (
          event === "INITIAL_SESSION" ||
          event === "SIGNED_IN"
        ) {

          const shouldShowSetup =
            sessionStorage.getItem(
              "piplineShowSetupAfterGoogle"
            );

          if (shouldShowSetup === "true") {

            // Remove flag after processing.

            sessionStorage.removeItem(
              "piplineShowSetupAfterGoogle"
            );

            setupFlowRef.current = true;

            setShowSetup(true);
            setShowWizard(false);

            // Keep existing profile during an update.
            // Only clear profile for a new user.

            const savedProfile = localStorage.getItem(
              `piplineProfile_${currentUser.id}`
            );

            setStudentProfile(
              savedProfile
                ? JSON.parse(savedProfile)
                : null
            );

          } else if (!setupFlowRef.current) {

            loadUserProfile(currentUser);

          }

          setAuthLoading(false);
        }
      }
    );

    // GET EXISTING SESSION

    async function initializeAuth() {
      try {
        const { data, error } =
          await supabase.auth.getSession();

        if (error) throw error;

        if (!mounted) return;

        // If INITIAL_SESSION already handled the session,
        // don't overwrite its screen selection.

        if (data.session && setupFlowRef.current) {
          return;
        }

        if (data.session?.user) {

          const currentUser = data.session.user;

          setUser(currentUser);

          const shouldShowSetup =
            sessionStorage.getItem(
              "piplineShowSetupAfterGoogle"
            );

          if (shouldShowSetup === "true") {

            sessionStorage.removeItem(
              "piplineShowSetupAfterGoogle"
            );

            setupFlowRef.current = true;

            setShowSetup(true);
            setShowWizard(false);

            const savedProfile = localStorage.getItem(
              `piplineProfile_${currentUser.id}`
            );

            setStudentProfile(
              savedProfile
                ? JSON.parse(savedProfile)
                : null
            );

          } else if (!setupFlowRef.current) {

            loadUserProfile(currentUser);

          }

        } else {

          setUser(null);
          setStudentProfile(null);
          setShowSetup(false);
          setShowWizard(false);

        }

      } catch (error) {
        console.error("Authentication error:", error);

      } finally {
        if (mounted) {
          setAuthLoading(false);
        }
      }
    }

    initializeAuth();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };

  }, []);

  // ======================================
  // UPDATE CAREER PROFILE
  // ======================================

  function handleUpdateCareerProfile() {
    setShowSetup(true);
    setShowWizard(false);
  }

  // ======================================
  // GEMINI AI ASSISTANT
  // ======================================

  async function askPip(e) {
    e.preventDefault();

    if (!question.trim()) return;

    setLoading(true);
    setAnswer("");

    try {
      const response = await fetch("/api/pip", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          message: question.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error?.message ||
          data.error ||
          "Something went wrong"
        );
      }

      setAnswer(
        data.reply || "Pip couldn't generate a reply."
      );

    } catch (error) {
      console.error("Pip error:", error);

      setAnswer(
        error.message || "Could not connect to Pip."
      );

    } finally {
      setLoading(false);
    }
  }

  // ======================================
  // COMPLETE ONBOARDING
  // ======================================

  function handleOnboardingComplete(profile) {
    if (!user) return;

    try {
      localStorage.setItem(
        `piplineProfile_${user.id}`,
        JSON.stringify(profile)
      );

      setStudentProfile(profile);

      setShowWizard(false);
      setShowSetup(false);

      setupFlowRef.current = false;

    } catch (error) {
      console.error("Could not save profile:", error);
      alert("Unable to save your profile. Please try again.");
    }
  }

  // ======================================
  // GOOGLE LOGOUT
  // ======================================

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Logout error:", error.message);
    }
  }

  // ======================================
  // SCREEN 1: LOADING
  // ======================================

  if (authLoading) {
    return (
      <div className="auth-loading">
        <PipMascot />

        <h2>Loading Pipline...</h2>

        <p>Getting everything ready for you.</p>
      </div>
    );
  }

  // ======================================
  // SCREEN 2: GOOGLE LOGIN
  // ======================================

  if (!user) {
    return <Login />;
  }

  // ======================================
  // SCREEN 3: SETUP INTRODUCTION
  // ======================================

  if (showSetup) {
    return (
      <SetupIntro
        onStart={() => {
          setShowSetup(false);
          setShowWizard(true);
        }}
      />
    );
  }

  // ======================================
  // SCREEN 4: ONBOARDING WIZARD
  // ======================================

  if (showWizard) {
    return (
      <OnboardingWizard
        onComplete={handleOnboardingComplete}
      />
    );
  }

  // ======================================
  // SCREEN 5: MAIN DASHBOARD
  // ======================================

  return (
    <main className="landing">

      {/* LEFT TIMELINE */}

      <div className="timeline">
        <div className="timeline-mascot">✦</div>

        {Array.from({ length: 12 }).map((_, i) => (
          <span key={i} className="timeline-dot" />
        ))}
      </div>

      {/* ORBITAL DESIGN */}

      <div className="orbit orbit-one" />
      <div className="orbit orbit-two" />

      {/* FLOATING CARDS */}

      <FloatingCard
        className="card-top-left"
        eyebrow="Internship · Koimilo"
        heading="Frontend UI Developer"
      >
        <strong className="match">96%</strong> match
      </FloatingCard>

      <FloatingCard
        className="card-middle-left"
        eyebrow="resume_final_v7.pdf"
        heading="Read by Pip"
      >
        profile filled in
      </FloatingCard>

      <FloatingCard
        className="card-bottom-left"
        eyebrow="Rules.pdf"
        heading="Demo video under 3 min"
      >
        <span className="fix-button">Fix this</span>
      </FloatingCard>

      <FloatingCard
        className="card-top-right"
        eyebrow="Hackathon · Unstop"
        heading="Build Setu 2026"
      >
        team checklist ready
      </FloatingCard>

      <FloatingCard
        className="card-middle-right"
        eyebrow="Client · Nagpur"
        heading="Sunrise Dental Care"
      >
        <span className="draft-button">Draft ready</span>
      </FloatingCard>

      {/* HERO SECTION */}

      <section className="hero">

        <PipMascot />

        <h1>Pipline</h1>

        <p className="hero-description">
          A career agent for students. Pip does the reading
          and searching for you, so you can spend your time
          on the work that gets you hired.
        </p>

        <button
          className="scroll-button"
          onClick={() =>
            document
              .getElementById("features")
              ?.scrollIntoView({
                behavior: "smooth",
              })
          }
        >
          <span>Scroll</span>
          <ArrowDown size={25} />
        </button>

      </section>

      {/* FEATURES SECTION */}

      <section className="features" id="features">

        <span className="section-label">
          MEET YOUR CAREER AGENT
        </span>

        <h2>Less searching. More doing.</h2>

        <p>
          Your opportunities, clients and career journey,
          all in one place.
        </p>

        <div className="feature-grid">

          <article>
            <BriefcaseBusiness />
            <h3>Opportunities</h3>
            <p>Find internships, jobs and hackathons.</p>
          </article>

          <article>
            <FileText />
            <h3>Resume intelligence</h3>
            <p>Let Pip read and improve your resume.</p>
          </article>

          <article>
            <Code2 />
            <h3>Client discovery</h3>
            <p>Find businesses that need your skills.</p>
          </article>

        </div>

        {/* UPDATE CAREER PROFILE */}

        <button
          className="setup-profile-button"
          onClick={handleUpdateCareerProfile}
        >
          {studentProfile
            ? "Update my career profile"
            : "Let's set you up"}
        </button>

      </section>

      {/* PIP CHAT BUTTON */}

      <button
        className="pip-chat-trigger"
        onClick={() => setChatOpen(!chatOpen)}
        aria-label="Open Pip AI assistant"
      >
        <Sparkles size={22} />
        Ask Pip
      </button>

      {/* PIP CHAT PANEL */}

      {chatOpen && (
        <div className="chat-panel">

          <h3>Hi! I'm Pip.</h3>

          <p>
            Your AI career assistant, powered by Gemini.
          </p>

          <form onSubmit={askPip}>

            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask me anything..."
            />

            <button disabled={loading}>
              {loading ? "Thinking..." : "Send"}
            </button>

          </form>

          {answer && (
            <div className="chat-answer">
              {answer}
            </div>
          )}

        </div>
      )}

      {/* LOGOUT */}

      <button
        className="logout-button"
        onClick={handleLogout}
        title="Sign out"
      >
        <LogOut size={18} />
        Sign out
      </button>

    </main>
  );
}

export default App;
