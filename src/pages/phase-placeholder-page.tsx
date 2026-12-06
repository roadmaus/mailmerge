import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function PhasePlaceholderPage({ title }: { title: string }) {
  return (
    <Card className="border-border/80 bg-card shadow-sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Diese Ansicht folgt in der nächsten Implementierungsphase laut SPEC.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">Die Seite nutzt bereits das neue, reduzierte Layout-System.</p>
      </CardContent>
    </Card>
  )
}
