import { LayoutDashboard, Users, ContactRound, LibraryBig, Layers3, CalendarCheck2, ClipboardList, FilePenLine, BookOpen, FlaskConical, GraduationCap, Wallet, Award, Megaphone, ChartNoAxesCombined, Settings, CalendarDays, Trophy, BriefcaseBusiness, NotebookPen, MessagesSquare, Building2, School } from 'lucide-react'
import type { Role } from './api'
const admins:Role[]=['superAdmin','branchAdmin']
const academic:Role[]=[...admins,'faculty','student']
const all:Role[]=[...academic,'accountant','counsellor']
const manage:Role[]=[...admins,'faculty']
const operational:Role[]=[...admins,'counsellor','accountant']
export const nav = [
  {label:'Workspace',icon:LayoutDashboard,items:[
    {label:'Dashboard',path:'/',icon:LayoutDashboard,roles:all},
    {label:'Calendar',path:'/calendar',icon:CalendarDays,roles:academic},
  ]},
  {label:'Academics',icon:School,items:[
    {label:'Students',path:'/students',icon:Users,roles:[...operational,'faculty'] as Role[]},
    {label:'Faculty',path:'/faculty',icon:ContactRound,roles:[...admins,'counsellor'] as Role[]},
    {label:'Courses',path:'/courses',icon:LibraryBig,roles:all},
    {label:'Batches',path:'/batches',icon:Layers3,roles:all},
    {label:'Attendance',path:'/attendance',icon:CalendarCheck2,roles:academic},
    {label:'Lecture logs',path:'/lectures',icon:NotebookPen,roles:academic},
  ]},
  {label:'Learning',icon:BookOpen,items:[
    {label:'Knowledge Hub',path:'/knowledge',icon:BookOpen,roles:academic},
    {label:'Assignments',path:'/assignments',icon:ClipboardList,roles:academic},
    {label:'Examinations',path:'/exams',icon:FilePenLine,roles:academic},
    {label:'Practical Labs',path:'/labs',icon:FlaskConical,roles:academic},
    {label:'Competitions',path:'/competitions',icon:Trophy,roles:academic},
    {label:'Achievements',path:'/achievements',icon:Award,roles:['student'] as Role[]},
    {label:'Discussions',path:'/discussions',icon:MessagesSquare,roles:academic},
  ]},
  {label:'Institute',icon:Building2,items:[
    {label:'Internships',path:'/internships',icon:GraduationCap,roles:academic},
    {label:'Fees & payments',path:'/fees',icon:Wallet,roles:[...admins,'accountant','student'] as Role[]},
    {label:'Certificates',path:'/certificates',icon:Award,roles:[...admins,'student'] as Role[]},
    {label:'Career Hub',path:'/career',icon:BriefcaseBusiness,roles:[...admins,'counsellor','student'] as Role[]},
    {label:'Announcements',path:'/announcements',icon:Megaphone,roles:all},
    {label:'Reports',path:'/reports',icon:ChartNoAxesCombined,roles:[...manage,'accountant','counsellor'] as Role[]},
    {label:'Branches',path:'/branches',icon:Building2,roles:['superAdmin'] as Role[]},
    {label:'Settings',path:'/settings',icon:Settings,roles:all},
  ]},
]
export const entries=nav.flatMap(section=>section.items)

