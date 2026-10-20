import React from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { StaffCheckInView } from '../features/checkin/StaffCheckInView';

export const StaffCheckInPage: React.FC = () => {
  return (
    <div className="min-h-screen py-8 sm:py-12">
      <Section id="staff-checkin-portal">
        <div className="mb-8 text-center max-w-2xl mx-auto space-y-2">
          <SectionHeading
            badge="Staff Counter Terminal"
            title="Lounge Check-In & Station Assignment"
            subtitle="Validate customer QR passes, verify booking legitimacy, and allocate physical gaming bays."
          />
        </div>

        <StaffCheckInView />
      </Section>
    </div>
  );
};

export default StaffCheckInPage;
