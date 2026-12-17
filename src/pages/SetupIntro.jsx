
import { useState } from "react";
import {
  Bot, Compass, Store, ShieldCheck, ArrowRight
} from "lucide-react";
import "./SetupIntro.css";

export default function SetupIntro({ onStart }) {
  return (
    <main className="setup-page">
      <div className="setup-card">
        <div className="setup-mascot">
          <Bot size={25} />
        </div>

        <h1>Hi! Here's how Pipline finds you work.</h1>

        <div className="setup-feature">
          <div className="setup-icon">
            <Compass />
          </div>
          <div>
            <h3>Opportunities</h3>
            <p>Internships, jobs and hackathons, ranked by how well they fit you.</p>
          </div>
        </div>

        <div className="setup-feature">
          <div className="setup-icon">
            <Store />
          </div>
          <div>
            <h3>Clients</h3>
            <p>Local businesses whose websites have a problem you can fix, each with a draft email.</p>
          </div>
        </div>

        <div className="setup-feature">
          <div className="setup-icon">
            <ShieldCheck />
          </div>
          <div>
            <h3>You approve every email</h3>
            <p>You read each draft and send it yourself.</p>
          </div>
        </div>

        <p className="setup-note">
          Next, 8 quick questions so the agent knows you.
          The first three are needed; you can skip the rest.
          After that, Pip shows you around each screen.
        </p>

        <button className="setup-start" onClick={onStart}>
          Let's set you up
          <ArrowRight size={17} />
        </button>
      </div>
    </main>
  );
}
