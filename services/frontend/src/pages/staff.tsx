// Doctor and admin screens, loaded as one chunk on first use (see routes.tsx).
import { AdminHome } from "./admin/AdminHome";
import { AdminUsers } from "./admin/AdminUsers";
import { DetectionList } from "./doctor/DetectionList";
import { DoctorPatients } from "./doctor/DoctorPatients";
import { ModelsPage } from "./doctor/ModelsPage";
import { ReviewPage } from "./doctor/ReviewPage";

export const queue = <DetectionList mode="queue" />;
export const allRecordings = <DetectionList mode="all" />;
export const review = <ReviewPage />;
export const doctorPatients = <DoctorPatients />;
export const models = <ModelsPage />;
export const adminHome = <AdminHome />;
export const adminDoctors = <AdminUsers role="doctors" />;
export const adminPatients = <AdminUsers role="patients" />;
