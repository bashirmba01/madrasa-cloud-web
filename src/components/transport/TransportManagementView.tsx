import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { dataService } from '../../services/dataService';
import { TransportRoute, TransportEnrollment, Student, ClassItem } from '../../types';
import { createWhatsAppLink, getLocalTodayIso } from '../../utils/formatters';
import {
  Bus,
  Plus,
  Trash2,
  Edit2,
  Phone,
  Users,
  MapPin,
  Search,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Calendar,
  DollarSign,
  Fuel,
  Share2,
} from 'lucide-react';

export const TransportManagementView: React.FC = () => {
  const { language } = useLanguage();
  const isEn = language === 'en';

  const [routes, setRoutes] = useState<TransportRoute[]>(() => dataService.getTransportRoutes());
  const [enrollments, setEnrollments] = useState<TransportEnrollment[]>(() => dataService.getTransportEnrollments());
  const [students] = useState<Student[]>(() => dataService.getStudents());
  const [classes] = useState<ClassItem[]>(() => dataService.getClasses());

  const [activeTab, setActiveTab] = useState<'routes' | 'students' | 'expenses'>('routes');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRouteModalOpen, setIsRouteModalOpen] = useState(false);
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [printRoute, setPrintRoute] = useState<TransportRoute | null>(null);

  // Form states
  const [routeForm, setRouteForm] = useState<Partial<TransportRoute>>({
    routeName: '',
    routeNameUrdu: '',
    vehicleNo: '',
    driverName: '',
    driverPhone: '',
    monthlyFee: 2000,
    capacity: 20,
    stops: [],
    isActive: true,
  });
  const [stopInput, setStopInput] = useState('');

  const [enrollForm, setEnrollForm] = useState({
    studentId: students[0]?.id || 1,
    routeId: routes[0]?.id || 'TR-01',
    stopName: '',
    monthlyFee: 2000,
  });

  // Calculate fleet metrics
  const totalFleetCapacity = useMemo(() => routes.reduce((sum, r) => sum + r.capacity, 0), [routes]);
  const totalEnrolled = useMemo(() => enrollments.filter(e => e.isActive).length, [enrollments]);
  const totalMonthlyTransportFee = useMemo(
    () => enrollments.filter(e => e.isActive).reduce((sum, e) => sum + e.monthlyFee, 0),
    [enrollments]
  );

  const handleSaveRoute = (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeForm.routeName || !routeForm.vehicleNo || !routeForm.driverName) return;

    const newRoute: TransportRoute = {
      id: routeForm.id || `TR-${String(routes.length + 1).padStart(2, '0')}`,
      routeName: routeForm.routeName,
      routeNameUrdu: routeForm.routeNameUrdu || routeForm.routeName,
      vehicleNo: routeForm.vehicleNo,
      driverName: routeForm.driverName,
      driverPhone: routeForm.driverPhone || '0300-1234567',
      monthlyFee: Number(routeForm.monthlyFee) || 2000,
      capacity: Number(routeForm.capacity) || 20,
      stops: routeForm.stops && routeForm.stops.length > 0 ? routeForm.stops : ['Main Stop', 'Campus Gate'],
      isActive: true,
    };

    dataService.saveTransportRoute(newRoute);
    setRoutes(dataService.getTransportRoutes());
    setIsRouteModalOpen(false);
    setRouteForm({
      routeName: '',
      routeNameUrdu: '',
      vehicleNo: '',
      driverName: '',
      driverPhone: '',
      monthlyFee: 2000,
      capacity: 20,
      stops: [],
      isActive: true,
    });
  };

  const handleDeleteRoute = (id: string) => {
    if (window.confirm(isEn ? 'Are you sure you want to delete this transport route?' : 'کیا آپ واقعی یہ ٹرانسپورٹ روٹ ڈیلیٹ کرنا چاہتے ہیں؟')) {
      dataService.deleteTransportRoute(id);
      setRoutes(dataService.getTransportRoutes());
    }
  };

  const handleEnrollStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const targetRoute = routes.find(r => r.id === enrollForm.routeId);
    const newEnroll: TransportEnrollment = {
      id: `TE-${Date.now()}`,
      studentId: Number(enrollForm.studentId),
      routeId: enrollForm.routeId,
      stopName: enrollForm.stopName || targetRoute?.stops[0] || 'Designated Stop',
      monthlyFee: Number(enrollForm.monthlyFee) || (targetRoute?.monthlyFee || 2000),
      startDate: getLocalTodayIso(),
      isActive: true,
    };

    dataService.saveTransportEnrollment(newEnroll);
    setEnrollments(dataService.getTransportEnrollments());
    setIsEnrollModalOpen(false);
  };

  const handleDeleteEnrollment = (id: string) => {
    dataService.deleteTransportEnrollment(id);
    setEnrollments(dataService.getTransportEnrollments());
  };

  const filteredRoutes = routes.filter(r =>
    r.routeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.driverName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    r.vehicleNo.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header with Title and Quick Stats */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-stone-900 p-5 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Bus className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-stone-900 dark:text-stone-100 flex items-center gap-2">
              {isEn ? 'School Transport & Fleet Hub' : 'اسکول وین و ٹرانسپورٹ فلیٹ'}
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                Pick & Drop
              </span>
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 font-medium">
              {isEn
                ? 'Manage school buses, vans, driver schedules, student pick & drop routes, and transport fees'
                : 'اسکول وینز، ڈرائیورز، پک اینڈ ڈراپ روٹس اور ماہانہ ٹرانسپورٹ فیس کا مکمل انتظام'}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsRouteModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {isEn ? 'Add Transport Route' : 'نیا وین روٹ شامل کریں'}
          </button>
          <button
            onClick={() => setIsEnrollModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
          >
            <Users className="w-4 h-4" />
            {isEn ? 'Enroll Student in Van' : 'طالب علم کو وین لگائیں'}
          </button>
        </div>
      </div>

      {/* Fleet KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 block mb-1">
            {isEn ? 'Active Routes' : 'کل وین روٹس'}
          </span>
          <span className="text-2xl font-black text-amber-600 dark:text-amber-400">{routes.length}</span>
          <span className="text-[10px] text-stone-400 block mt-1 font-mono">{routes.filter(r => r.isActive).length} {routes.filter(r => r.isActive).length === 1 ? 'vehicle' : 'vehicles'} operating</span>
        </div>
        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 block mb-1">
            {isEn ? 'Enrolled Students' : 'ٹرانسپورٹ طلباء'}
          </span>
          <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">{totalEnrolled}</span>
          <span className="text-[10px] text-stone-400 block mt-1 font-mono">Capacity: {totalFleetCapacity} seats</span>
        </div>
        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 block mb-1">
            {isEn ? 'Monthly Transport Revenue' : 'ماہانہ ٹرانسپورٹ آمدن'}
          </span>
          <span className="text-2xl font-black text-cyan-600 dark:text-cyan-400">Rs. {totalMonthlyTransportFee.toLocaleString()}</span>
          <span className="text-[10px] text-stone-400 block mt-1 font-mono">Billed with tuition fee</span>
        </div>
        <div className="bg-white dark:bg-stone-900 p-4 rounded-xl border border-stone-200 dark:border-stone-800 shadow-sm">
          <span className="text-[11px] font-bold text-stone-500 dark:text-stone-400 block mb-1">
            {isEn ? 'Fleet Occupancy Rate' : 'وین سیٹ اوکیوپینسی'}
          </span>
          <span className="text-2xl font-black text-purple-600 dark:text-purple-400">
            {totalFleetCapacity > 0 ? Math.round((totalEnrolled / totalFleetCapacity) * 100) : 0}%
          </span>
          <span className="text-[10px] text-stone-400 block mt-1 font-mono">{totalFleetCapacity - totalEnrolled} seats available</span>
        </div>
      </div>

      {/* Tabs and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-3">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveTab('routes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'routes'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700'
            }`}
          >
            🚌 {isEn ? 'Vehicle Routes & Drivers' : 'وین روٹس و ڈرائیورز'}
          </button>
          <button
            onClick={() => setActiveTab('students')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'students'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-700'
            }`}
          >
            👥 {isEn ? 'Enrolled Students & Stops' : 'طلباء لسٹ و اسٹاپس'}
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute start-3 top-2.5 text-stone-400" />
          <input
            type="text"
            placeholder={isEn ? 'Search route, driver, or van...' : 'روٹ، ڈرائیور یا وین نمبر تلاش کریں...'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full ps-9 pe-3 py-1.5 text-xs rounded-xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 text-stone-900 dark:text-stone-100"
          />
        </div>
      </div>

      {/* 1. ROUTES TAB */}
      {activeTab === 'routes' && (
        filteredRoutes.length === 0 ? (
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-10 text-center text-xs text-stone-500">
            <Bus className="w-8 h-8 mx-auto mb-2 text-amber-500/60" />
            <p className="font-bold text-stone-700 dark:text-stone-300">
              {isEn ? 'No transport routes added yet.' : 'ابھی کوئی ٹرانسپورٹ روٹ شامل نہیں کیا گیا۔'}
            </p>
            <p className="mt-1">{isEn ? 'Click "+ Add Route / Van" above to register school vans, drivers & monthly fees.' : 'اسکول وین، ڈرائیور اور ماہانہ کرایہ درج کرنے کے لیے "+ Add Route / Van" پر کلک کریں۔'}</p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRoutes.map((r) => {
            const enrolledInRoute = enrollments.filter(e => e.routeId === r.id && e.isActive);
            return (
              <div
                key={r.id}
                className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-5 shadow-sm flex flex-col justify-between hover:border-amber-500/40 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                        {r.id}
                      </span>
                      <h3 className="text-sm font-black text-stone-900 dark:text-stone-100 mt-1">
                        {isEn ? r.routeName : r.routeNameUrdu || r.routeName}
                      </h3>
                      <p className="text-[11px] font-mono text-amber-600 dark:text-amber-400 font-bold mt-0.5">
                        {r.vehicleNo}
                      </p>
                    </div>
                    <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800/50">
                      Rs. {r.monthlyFee}/mo
                    </span>
                  </div>

                  <div className="space-y-2 py-3 border-y border-stone-100 dark:border-stone-800/60 my-2 text-xs">
                    <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                      <span className="flex items-center gap-1.5 text-stone-400">
                        <Users className="w-3.5 h-3.5" />
                        {isEn ? 'Driver:' : 'ڈرائیور:'}
                      </span>
                      <span className="font-bold">{r.driverName}</span>
                    </div>

                    <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                      <span className="flex items-center gap-1.5 text-stone-400">
                        <Phone className="w-3.5 h-3.5" />
                        {isEn ? 'Contact:' : 'رابطہ فون:'}
                      </span>
                      <a href={`tel:${r.driverPhone}`} className="font-mono font-bold text-amber-600 hover:underline">
                        {r.driverPhone}
                      </a>
                    </div>

                    <div className="flex items-center justify-between text-stone-600 dark:text-stone-300">
                      <span className="flex items-center gap-1.5 text-stone-400">
                        <Bus className="w-3.5 h-3.5" />
                        {isEn ? 'Seats / Enrolled:' : 'سیٹیں / طلباء:'}
                      </span>
                      <span className="font-mono font-bold">
                        {enrolledInRoute.length} / {r.capacity} ({r.capacity - enrolledInRoute.length} seats free)
                      </span>
                    </div>
                  </div>

                  {/* Route Stops Tags */}
                  <div className="mt-3">
                    <span className="text-[10px] font-bold text-stone-400 block mb-1.5">
                      📍 {isEn ? 'Designated Route Stops:' : 'مقررہ اسٹاپس:'}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {r.stops.map((stop, sIdx) => (
                        <span
                          key={sIdx}
                          className="px-2 py-0.5 rounded text-[10px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300"
                        >
                          {stop}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <a
                      href={createWhatsAppLink(r.driverPhone, '')}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      💬 WhatsApp Driver
                    </a>
                    <button
                      onClick={() => setPrintRoute(r)}
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                      title={isEn ? 'Print Driver Passenger Roster Sheet' : 'ڈرائیور روٹ لسٹ پرنٹ کریں'}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      {isEn ? 'Driver Sheet' : 'ڈرائیور شیٹ'}
                    </button>
                  </div>
                  <button
                    onClick={() => handleDeleteRoute(r.id)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    title="Delete Route"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        )
      )}

      {/* 2. STUDENTS TAB */}
      {activeTab === 'students' && (
        enrollments.length === 0 ? (
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-10 text-center text-xs text-stone-500">
            <Users className="w-8 h-8 mx-auto mb-2 text-emerald-500/60" />
            <p className="font-bold text-stone-700 dark:text-stone-300">
              {isEn ? 'No students enrolled in transport yet.' : 'ابھی کوئی طالب علم ٹرانسپورٹ میں رجسٹرڈ نہیں ہے۔'}
            </p>
            <p className="mt-1">{isEn ? 'Click "Enroll Student" to assign a pickup route and monthly transport fee.' : 'کسی طالب علم کو وین روٹ پر لگانے کے لیے "Enroll Student" دبائیں۔'}</p>
          </div>
        ) : (
        <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-start text-xs sticky-first-col">
              <thead className="bg-stone-50 dark:bg-stone-800/60 border-b border-stone-200 dark:border-stone-800 text-stone-500 dark:text-stone-400">
                <tr>
                  <th className="py-3 px-4 text-start font-bold">#</th>
                  <th className="py-3 px-4 text-start font-bold">{isEn ? 'Student Name' : 'طالب علم کا نام'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isEn ? 'Class' : 'کلاس'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isEn ? 'Assigned Route' : 'متعلقہ وین روٹ'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isEn ? 'Designated Stop' : 'مقررہ اسٹاپ'}</th>
                  <th className="py-3 px-4 text-start font-bold">{isEn ? 'Driver Phone' : 'ڈرائیور فون'}</th>
                  <th className="py-3 px-4 text-end font-bold">{isEn ? 'Monthly Fee' : 'ماہانہ فیس'}</th>
                  <th className="py-3 px-4 text-center font-bold">{isEn ? 'Actions' : 'ایکشن'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-stone-700 dark:text-stone-300">
                {enrollments.map((enr, idx) => {
                  const student = students.find(s => s.id === enr.studentId);
                  const route = routes.find(r => r.id === enr.routeId);
                  const studentClass = classes.find(c => c.id === student?.classId);

                  return (
                    <tr key={enr.id} className="hover:bg-stone-50/60 dark:hover:bg-stone-800/40 transition-colors">
                      <td className="py-3 px-4 font-mono text-stone-400">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-stone-900 dark:text-stone-100 block">
                          {student?.fullName || `Student #${enr.studentId}`}
                        </span>
                        <span className="text-[10px] text-stone-400 font-mono">
                          ADM: {student?.admissionNo}
                        </span>
                      </td>
                      <td className="py-3 px-4">{studentClass?.name || 'Class 1'}</td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-amber-600 dark:text-amber-400 block">
                          {route?.routeName || enr.routeId}
                        </span>
                        <span className="text-[10px] text-stone-400 font-mono">{route?.vehicleNo}</span>
                      </td>
                      <td className="py-3 px-4 font-medium">{enr.stopName}</td>
                      <td className="py-3 px-4 font-mono">
                        <a href={`tel:${route?.driverPhone}`} className="text-cyan-600 hover:underline">
                          {route?.driverPhone}
                        </a>
                      </td>
                      <td className="py-3 px-4 text-end font-black text-emerald-600 dark:text-emerald-400 font-mono">
                        Rs. {enr.monthlyFee.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => handleDeleteEnrollment(enr.id)}
                          className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Remove from transport"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        )
      )}

      {/* MODAL: ADD ROUTE */}
      {isRouteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-stone-900 dark:text-stone-100">
              🚌 {isEn ? 'Add New Transport Route' : 'نیا ٹرانسپورٹ روٹ درج کریں'}
            </h3>
            <form onSubmit={handleSaveRoute} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  {isEn ? 'Route Name (e.g. Route 4: Satellite Town)' : 'روٹ کا نام'}
                </label>
                <input
                  type="text"
                  required
                  value={routeForm.routeName}
                  onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    {isEn ? 'Vehicle No (e.g. QTA-5501)' : 'گاڑی / وین نمبر'}
                  </label>
                  <input
                    type="text"
                    required
                    value={routeForm.vehicleNo}
                    onChange={(e) => setRouteForm({ ...routeForm, vehicleNo: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    {isEn ? 'Capacity (Seats)' : 'نشستوں کی تعداد'}
                  </label>
                  <input
                    type="number"
                    required
                    value={routeForm.capacity}
                    onChange={(e) => setRouteForm({ ...routeForm, capacity: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    {isEn ? 'Driver Name' : 'ڈرائیور کا نام'}
                  </label>
                  <input
                    type="text"
                    required
                    value={routeForm.driverName}
                    onChange={(e) => setRouteForm({ ...routeForm, driverName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700"
                  />
                </div>
                <div>
                  <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    {isEn ? 'Driver Phone' : 'ڈرائیور موبائل فون'}
                  </label>
                  <input
                    type="text"
                    required
                    value={routeForm.driverPhone}
                    onChange={(e) => setRouteForm({ ...routeForm, driverPhone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  {isEn ? 'Monthly Transport Fee (PKR)' : 'ماہانہ پک اینڈ ڈراپ فیس'}
                </label>
                <input
                  type="number"
                  required
                  value={routeForm.monthlyFee}
                  onChange={(e) => setRouteForm({ ...routeForm, monthlyFee: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsRouteModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold hover:bg-amber-700 cursor-pointer"
                >
                  {isEn ? 'Save Route' : 'روٹ محفوظ کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ENROLL STUDENT */}
      {isEnrollModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-stone-200 dark:border-stone-800 shadow-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-stone-900 dark:text-stone-100">
              👥 {isEn ? 'Enroll Student in School Transport' : 'طالب علم کو اسکول وین میں رجسٹر کریں'}
            </h3>
            <form onSubmit={handleEnrollStudent} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  {isEn ? 'Select Student' : 'طالب علم منتخب کریں'}
                </label>
                <select
                  value={enrollForm.studentId}
                  onChange={(e) => setEnrollForm({ ...enrollForm, studentId: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                >
                  {students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} (ADM: {s.admissionNo}) — {s.className || 'Class'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  {isEn ? 'Select Van Route' : 'وین روٹ منتخب کریں'}
                </label>
                <select
                  value={enrollForm.routeId}
                  onChange={(e) => {
                    const rId = e.target.value;
                    const r = routes.find(x => x.id === rId);
                    setEnrollForm({
                      ...enrollForm,
                      routeId: rId,
                      monthlyFee: r?.monthlyFee || 2000,
                    });
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-bold"
                >
                  {routes.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.routeName} ({r.vehicleNo}) — Rs. {r.monthlyFee}/mo
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  {isEn ? 'Pick & Drop Stop Name' : 'پک اینڈ ڈراپ اسٹاپ کا نام'}
                </label>
                <input
                  type="text"
                  placeholder="e.g. Askari Checkpost Gate # 2"
                  value={enrollForm.stopName}
                  onChange={(e) => setEnrollForm({ ...enrollForm, stopName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700"
                />
              </div>

              <div>
                <label className="font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  {isEn ? 'Monthly Transport Fee' : 'ماہانہ فیس'}
                </label>
                <input
                  type="number"
                  value={enrollForm.monthlyFee}
                  onChange={(e) => setEnrollForm({ ...enrollForm, monthlyFee: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-stone-200 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => setIsEnrollModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'منسوخ'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  {isEn ? 'Confirm Enrollment' : 'وین رجسٹریشن مکمل کریں'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE DRIVER ROSTER SHEET MODAL */}
      {printRoute && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-stone-900 w-full max-w-2xl rounded-2xl border border-stone-300 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
            <div className="p-4 bg-stone-100 border-b border-stone-200 flex items-center justify-between print:hidden">
              <span className="font-bold text-stone-700 text-xs">
                {isEn ? 'Driver Passenger Sheet Preview' : 'ڈرائیور مسافر شیٹ پرنٹ پریویو'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {isEn ? 'Print Sheet' : 'پرنٹ کریں'}
                </button>
                <button
                  onClick={() => setPrintRoute(null)}
                  className="px-2.5 py-1.5 rounded-lg bg-stone-200 text-stone-700 hover:bg-stone-300 text-xs font-bold cursor-pointer"
                >
                  {isEn ? 'Close' : 'بند کریں'}
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs font-sans">
              {/* Header */}
              <div className="text-center border-b pb-3">
                <h2 className="text-base font-black uppercase tracking-wider text-stone-900">
                  {dataService.getSettings().schoolNameEn || dataService.getSettings().madrasaNameEn || 'School & University Cloud ERP'}
                </h2>
                <p className="text-[11px] text-stone-500">Transport Fleet & Student Logistics Department</p>
                <div className="inline-block mt-2 px-3 py-1 rounded bg-stone-900 text-amber-300 font-bold text-xs uppercase tracking-wide">
                  Official Van Passenger Roster & Pick-up List (ڈرائیور روٹ لسٹ)
                </div>
              </div>

              {/* Route & Driver Details */}
              <div className="grid grid-cols-2 gap-3 border p-3 rounded-xl bg-stone-50 text-[11px]">
                <div>
                  <p><span className="text-stone-500 font-bold">Route Name:</span> <strong>{printRoute.routeName}</strong></p>
                  <p><span className="text-stone-500 font-bold">Vehicle Reg #:</span> <strong className="font-mono text-stone-900">{printRoute.vehicleNo}</strong></p>
                  <p><span className="text-stone-500 font-bold">Capacity:</span> {printRoute.capacity} Passengers</p>
                </div>
                <div>
                  <p><span className="text-stone-500 font-bold">Driver Name:</span> <strong>{printRoute.driverName}</strong></p>
                  <p><span className="text-stone-500 font-bold">Driver Mobile:</span> <strong className="font-mono text-cyan-800">{printRoute.driverPhone}</strong></p>
                  <p><span className="text-stone-500 font-bold">Enrolled Students:</span> {enrollments.filter(e => e.routeId === printRoute.id && e.isActive).length} students</p>
                </div>
              </div>

              {/* Stops sequence */}
              <div className="p-2.5 rounded-xl border border-stone-200 bg-white text-[11px]">
                <span className="font-bold text-stone-600 block mb-1">📍 Designated Stops Sequence:</span>
                <p className="text-stone-800 font-medium">{printRoute.stops.join(' ➔ ')}</p>
              </div>

              {/* Passengers Table */}
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[480px] print:min-w-0 border-collapse border border-stone-300 text-start text-[11px]">
                  <thead>
                    <tr className="bg-stone-100 text-stone-700">
                      <th className="border border-stone-300 p-2 text-center w-8">#</th>
                      <th className="border border-stone-300 p-2 text-start">Student Name</th>
                      <th className="border border-stone-300 p-2 text-start">Admission #</th>
                      <th className="border border-stone-300 p-2 text-start">Class</th>
                      <th className="border border-stone-300 p-2 text-start">Designated Stop</th>
                      <th className="border border-stone-300 p-2 text-start">Guardian Contact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments
                      .filter(e => e.routeId === printRoute.id && e.isActive)
                      .map((enr, pIdx) => {
                        const s = students.find(st => st.id === enr.studentId);
                        const c = classes.find(cl => cl.id === s?.classId);
                        return (
                          <tr key={enr.id} className="border-b border-stone-200">
                            <td className="border border-stone-300 p-2 text-center font-mono">{pIdx + 1}</td>
                            <td className="border border-stone-300 p-2 font-bold text-stone-900">{s?.fullName || `Student #${enr.studentId}`}</td>
                            <td className="border border-stone-300 p-2 font-mono text-stone-600">{s?.admissionNo || 'N/A'}</td>
                            <td className="border border-stone-300 p-2">{c?.name || 'Class 1'}</td>
                            <td className="border border-stone-300 p-2 font-medium">{enr.stopName}</td>
                            <td className="border border-stone-300 p-2 font-mono text-stone-800">{s?.guardianPhone || '0300-1234567'}</td>
                          </tr>
                        );
                      })}
                    {enrollments.filter(e => e.routeId === printRoute.id && e.isActive).length === 0 && (
                      <tr>
                        <td colSpan={6} className="border border-stone-300 p-4 text-center text-stone-400">
                          No students currently assigned to this vehicle route.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Instructions & Signatures */}
              <div className="border border-dashed border-stone-300 p-2.5 rounded-xl bg-stone-50 text-[10px] text-stone-600 space-y-1">
                <span className="font-bold text-stone-800 block uppercase">Driver Safety Instructions (ضروری ہدایات برائے ڈرائیور):</span>
                <p>1. وین چلاتے وقت موبائل فون سننا یا تیز رفتاری قطعی ممنوع ہے۔</p>
                <p>2. ہر طالب علم کو اس کے مخصوص اسٹاپ سے سوار اور بحفاظت ڈراپ کریں۔</p>
                <p>3. روٹ میں تاخیر یا گاڑی میں خرابی کی صورت میں فوری طور پر اسکول ایڈمن کو مطلع کریں۔</p>
              </div>

              <div className="pt-6 grid grid-cols-2 gap-8 text-center text-xs">
                <div>
                  <div className="border-t border-stone-400 pt-1 font-bold text-stone-800">
                    Driver Signature (دستخط ڈرائیور)
                  </div>
                </div>
                <div>
                  <div className="border-t border-stone-400 pt-1 font-bold text-stone-800">
                    Transport In-charge / Admin (دستخط انچارج ٹرانسپورٹ)
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
