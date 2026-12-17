
import { useState } from "react";
import {
  ArrowLeft, ArrowRight, Check, Sparkles, Bot
} from "lucide-react";
import "./OnboardingWizard.css";

const questions = [
  {
    title: "What should Pip call you?",
    subtitle: "Let's start with the basics.",
    type: "text",
    field: "name",
    placeholder: "Your name",
    required: true,
  },
  {
    title: "What are your technical skills?",
    subtitle: "Select everything you know or have worked with.",
    type: "multi",
    field: "skills",
    required: true,
    options: [
      "JavaScript", "React", "Node.js", "Python",
      "Java", "C++", "HTML/CSS", "SQL",
      "MongoDB", "PostgreSQL", "Machine Learning",
      "AI", "Git/GitHub", "Cloud Computing",
      "UI/UX Design", "Other",
    ],
  },
  {
    title: "What kind of work are you looking for?",
    subtitle: "Choose the opportunities Pip should find.",
    type: "multi",
    field: "roles",
    required: true,
    options: [
      "Frontend Developer",
      "Backend Developer",
      "Full Stack Developer",
      "Software Engineer",
      "AI/ML Engineer",
      "Data Analyst",
      "Data Engineer",
      "UI/UX Designer",
      "DevOps Engineer",
      "Internships",
    ],
  },
  {
    title: "What's your education level?",
    subtitle: "This helps Pip find suitable opportunities.",
    type: "single",
    field: "education",
    options: [
      "High School",
      "Diploma",
      "Undergraduate",
      "Postgraduate",
      "Graduate",
      "Other",
    ],
  },
  {
    title: "Where would you like to work?",
    subtitle: "Select your preferred working arrangement.",
    type: "multi",
    field: "location",
    options: [
      "Remote",
      "On-site",
      "Hybrid",
      "Nagpur",
      "Pune",
      "Mumbai",
      "Bengaluru",
      "Anywhere in India",
    ],
  },
  {
    title: "How much experience do you have?",
    subtitle: "Projects, internships and freelance work count too.",
    type: "single",
    field: "experience",
    options: [
      "Beginner",
      "Academic projects",
      "1 internship",
      "Multiple internships",
      "1–2 years",
      "2+ years",
    ],
  },
  {
    title: "Which industries interest you?",
    subtitle: "Choose the fields you would love to explore.",
    type: "multi",
    field: "industries",
    options: [
      "Technology",
      "Artificial Intelligence",
      "FinTech",
      "Healthcare",
      "Education",
      "E-commerce",
      "Cybersecurity",
      "Startups",
      "Cloud Computing",
    ],
  },
  {
    title: "What's your biggest career goal?",
    subtitle: "Tell Pip what you're working towards.",
    type: "multi",
    field: "goals",
    options: [
      "Get my first internship",
      "Land a full-time job",
      "Build my portfolio",
      "Win hackathons",
      "Improve my coding skills",
      "Start freelancing",
      "Build my own startup",
      "Explore new technologies",
    ],
  },
];

export default function OnboardingWizard({ onComplete }) {
  const [step, setStep] = useState(0);

  const [profile, setProfile] = useState({
    name: "",
    skills: [],
    roles: [],
    education: "",
    location: [],
    experience: "",
    industries: [],
    goals: [],
  });

  const current = questions[step];

  const selected = profile[current.field];

  function update(value) {
    setProfile((prev) => ({
      ...prev,
      [current.field]: value,
    }));
  }

  function toggleOption(option) {
    if (current.type === "single") {
      update(option);
      return;
    }

    update(
      selected.includes(option)
        ? selected.filter((item) => item !== option)
        : [...selected, option]
    );
  }

  function next() {
    if (current.required) {
      if (
        typeof selected === "string" &&
        !selected.trim()
      ) return;

      if (Array.isArray(selected) && selected.length === 0) {
        return;
      }
    }

    if (step < questions.length - 1) {
      setStep(step + 1);
    } else {
      onComplete(profile);
    }
  }

  function skip() {
    if (step >= 3) {
      nextStep();
    }
  }

  function nextStep() {
    if (step < questions.length - 1) {
      setStep(step + 1);
    } else {
      onComplete(profile);
    }
  }

  const progress = ((step + 1) / questions.length) * 100;

  return (
    <main className="wizard-page">
      <div className="wizard-card">

        <div className="wizard-top">
          <div className="wizard-brand">
            <Bot size={23} />
            <span>Pipline</span>
          </div>

          <span className="wizard-counter">
            {step + 1} of 8
          </span>
        </div>

        <div className="wizard-progress">
          <div style={{ width: `${progress}%` }} />
        </div>

        <div className="wizard-content">
          <span className="wizard-label">
            <Sparkles size={14} />
            PERSONALIZE YOUR EXPERIENCE
          </span>

          <h1>{current.title}</h1>
          <p>{current.subtitle}</p>

          <div className="wizard-input-area">

            {current.type === "text" && (
              <input
                className="wizard-text-input"
                value={selected}
                onChange={(e) => update(e.target.value)}
                placeholder={current.placeholder}
                autoFocus
              />
            )}

            {(current.type === "multi" ||
              current.type === "single") && (
              <div className="wizard-options">
                {current.options.map((option) => {
                  const isSelected = Array.isArray(selected)
                    ? selected.includes(option)
                    : selected === option;

                  return (
                    <button
                      key={option}
                      type="button"
                      className={`wizard-option ${
                        isSelected ? "selected" : ""
                      }`}
                      onClick={() => toggleOption(option)}
                    >
                      {option}
                      {isSelected && <Check size={16} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="wizard-footer">
          <button
            className="wizard-back"
            onClick={() => setStep(step - 1)}
            disabled={step === 0}
          >
            <ArrowLeft size={17} />
            Back
          </button>

          <div className="wizard-footer-right">
            {step >= 3 && (
              <button
                className="wizard-skip"
                onClick={skip}
              >
                Skip
              </button>
            )}

            <button
              className="wizard-next"
              onClick={next}
            >
              {step === 7 ? "Finish setup" : "Continue"}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>

        <div className="wizard-bottom-note">
          Your information helps Pip personalize your career journey.
        </div>
      </div>
    </main>
  );
}
