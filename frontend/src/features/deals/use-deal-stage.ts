"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api-client";
import { humanize } from "@/lib/format";
import { invalidateCrm } from "@/lib/query-keys";
import type { DealStage } from "@/lib/types";

/** PATCH /deals/{id} with a new stage; the API records the stage history. */
export function useDealStage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: DealStage }) => api.deals.update(id, { stage }),
    onSuccess: async (deal) => {
      await invalidateCrm(queryClient);
      toast.success(`"${deal.name}" moved to ${humanize(deal.stage)}`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
}
