"use client";

import React from "react";
import { Home } from "lucide-react";

export type UserRole = "student" | "teacher" | "admin";

interface RoleSelectionScreenProps {
  onSelectRole: (role: UserRole) => void;
  onBack: () => void;
  onExitHome: () => void;
}

export function RoleSelectionScreen({
  onSelectRole,
  onExitHome,
}: RoleSelectionScreenProps) {
  const roles = [
    {
      id: "student" as UserRole,
      title: "Student",
      subtitle: "Study with your syllabus AI tutor",
      accentColor: "#0071e3",
      image: "./assets/3d/role_student_3d.jpg",
      buttonText: "Continue as Student",
      buttonClass: "bg-[#0071e3] hover:bg-[#0077ed] text-white",
    },
    {
      id: "teacher" as UserRole,
      title: "Teacher",
      subtitle: "Build courses and exam blueprints",
      accentColor: "#ff9f0a",
      image: "./assets/3d/role_teacher_3d.jpg",
      buttonText: "Continue as Teacher",
      buttonClass: "bg-[#ff9f0a] hover:bg-[#ffb020] text-black",
    },
  ];

  return (
    <div className="min-h-[100dvh] w-full bg-black text-[#f5f5f7] flex flex-col justify-between px-4 sm:px-8 lg:px-12 py-5 sm:py-8 select-none antialiased overflow-y-auto">
      {/* Header */}
      <header className="w-full max-w-4xl mx-auto flex flex-col sm:relative sm:flex-row sm:items-center sm:justify-center gap-4 sm:gap-0">
        <div className="flex items-center justify-between sm:absolute sm:left-0 sm:top-1/2 sm:-translate-y-1/2 w-full sm:w-auto">
          <button
            type="button"
            onClick={onExitHome}
            className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#161618] hover:bg-[#1c1c1e] text-xs sm:text-sm font-medium text-[#86868b] hover:text-white border border-white/10 transition-all cursor-pointer active:scale-95"
          >
            <Home className="h-4 w-4 text-[#0071e3]" />
            <span>Home</span>
          </button>
        </div>

        <div className="text-center sm:px-28">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight">
            Choose Your Role
          </h1>
          <p className="text-xs sm:text-sm text-[#86868b] mt-1.5">
            Select how you want to use Axiom.
          </p>
        </div>
      </header>

      {/* Role Cards */}
      <main className="w-full max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-7 my-auto py-8">
        {roles.map((role) => (
          <div
            key={role.id}
            onClick={() => onSelectRole(role.id)}
            className="group relative rounded-3xl bg-[#161618] border border-white/10 hover:border-white/25 transition-all duration-200 flex flex-col overflow-hidden shadow-2xl cursor-pointer"
          >
            {/* 3D Artwork */}
            <div className="relative w-full h-48 sm:h-60 bg-[#0c0c0e] border-b border-white/[0.08] flex items-center justify-center p-4 overflow-hidden">
              <div
                className="absolute inset-0 opacity-25 group-hover:opacity-45 transition-opacity duration-500 blur-2xl"
                style={{ backgroundColor: role.accentColor }}
              />
              <img
                src={role.image}
                alt={role.title}
                className="relative z-10 max-h-full max-w-full object-contain rounded-2xl group-hover:scale-105 transition-transform duration-500 shadow-2xl"
              />
            </div>

            {/* Minimal Content */}
            <div className="p-6 sm:p-7 flex flex-col items-center text-center gap-4">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  {role.title}
                </h2>
                <p className="text-xs sm:text-sm text-[#86868b] mt-1">
                  {role.subtitle}
                </p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRole(role.id);
                }}
                className={`w-full py-3.5 px-5 rounded-2xl text-sm font-semibold transition-all shadow-md active:scale-[0.98] cursor-pointer ${role.buttonClass}`}
              >
                {role.buttonText}
              </button>
            </div>
          </div>
        ))}
      </main>

      <div className="h-4" />
    </div>
  );
}
