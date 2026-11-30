import { TableContainer } from "@/components/layout/table-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SampleBadge } from "./sample-badge";

const EVENTS = [
  { user: "alice", ip: "10.0.0.12", result: "成功", time: "5 分钟前" },
  { user: "bob", ip: "10.0.0.37", result: "失败", time: "12 分钟前" },
  { user: "carol", ip: "10.0.1.8", result: "成功", time: "1 小时前" },
];

export function RecentEvents() {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>最近登录事件</CardTitle>
        <SampleBadge />
      </CardHeader>
      <CardContent>
        <TableContainer>
          <Table>
            <TableCaption>最近登录事件</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">用户</TableHead>
                <TableHead scope="col">来源地址</TableHead>
                <TableHead scope="col">结果</TableHead>
                <TableHead scope="col">时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {EVENTS.map((e) => (
                <TableRow key={e.user}>
                  <TableCell className="font-medium">{e.user}</TableCell>
                  <TableCell>{e.ip}</TableCell>
                  <TableCell>{e.result}</TableCell>
                  <TableCell className="text-muted">{e.time}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </CardContent>
    </Card>
  );
}
