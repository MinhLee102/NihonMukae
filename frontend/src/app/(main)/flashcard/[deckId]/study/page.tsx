"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { RequireAuth } from "@/components/flashcard/RequireAuth";
import { StudySession } from "@/components/flashcard/StudySession";

export default function StudyPage() {
  const { deckId } = useParams<{ deckId: string }>();
  return (
    <RequireAuth>
      <Suspense>
        <StudySession deckId={deckId} />
      </Suspense>
    </RequireAuth>
  );
}
