"use client";

import { Flame, MessageSquare } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Client tab shell; panel contents are rendered on the server and passed in. */
export function ProfileTabs({
  weldCount,
  commentCount,
  welds,
  comments,
}: {
  weldCount: number;
  commentCount: number;
  welds: React.ReactNode;
  comments: React.ReactNode;
}) {
  return (
    <Tabs defaultValue="welds" className="gap-4">
      <TabsList aria-label="Profile sections">
        <TabsTrigger value="welds" className="px-3">
          <Flame />
          Welds
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{weldCount}</span>
        </TabsTrigger>
        <TabsTrigger value="comments" className="px-3">
          <MessageSquare />
          Comments
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{commentCount}</span>
        </TabsTrigger>
      </TabsList>
      <TabsContent value="welds">{welds}</TabsContent>
      <TabsContent value="comments">{comments}</TabsContent>
    </Tabs>
  );
}
