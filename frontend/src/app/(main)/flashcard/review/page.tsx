"use client";

import { Suspense } from "react";
import { RequireAuth } from "@/components/flashcard/RequireAuth";
import { StudySession } from "@/components/flashcard/StudySession";

/** Due cards of every deck in one queue. */
export default function ReviewPage() {
  return (
    <RequireAuth>
      <Suspense>
        <StudySession />
      </Suspense>
    </RequireAuth>
  );
}
