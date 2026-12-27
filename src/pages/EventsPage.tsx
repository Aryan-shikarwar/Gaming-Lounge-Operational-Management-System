import React, { useState } from 'react';
import { Section } from '../components/ui/Section';
import { SectionHeading } from '../components/ui/SectionHeading';
import { Card, CardHeader, CardTitle, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { Select } from '../components/ui/Select';
import { FormField } from '../components/ui/FormField';
import { Badge } from '../components/ui/Badge';
import { useToast } from '../components/ui/useToast';
import { ARENAOS_BUSINESS_INFO } from '../config/arenaosData';

export const EventsPage: React.FC = () => {
  const { showToast } = useToast();
  const [formData, setFormData] = useState({
    organizerName: '',
    contactPhone: '',
    groupSize: '8-12',
    eventType: 'birthday',
    datePreference: '',
    notes: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.organizerName.trim() || !formData.contactPhone.trim()) {
      showToast({
        type: 'warning',
        title: 'Missing Details',
        message: 'Please provide organizer name and phone number.'
      });
      return;
    }

    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      showToast({
        type: 'success',
        title: 'Event Request Received',
        message: 'Our events coordinator will review and contact you with package options!'
      });
      setFormData({
        organizerName: '',
        contactPhone: '',
        groupSize: '8-12',
        eventType: 'birthday',
        datePreference: '',
        notes: ''
      });
    }, 600);
  };

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="GROUP EXPERIENCES"
          badgeVariant="purple"
          title="Private Lounge Events & Clan Tournaments"
          subtitle="Host your next birthday celebration, college squad showdown, or private esports competition at any ArenaOS-powered lounge."
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 max-w-6xl mx-auto">
          {/* Left Column: Event Packages */}
          <div className="lg:col-span-5 space-y-6">
            <Card variant="elevated" className="p-6 border-border/80">
              <Badge variant="purple" size="sm">CUSTOM PACKAGES</Badge>
              <h3 className="text-xl font-bold text-white mt-2 font-display">
                What’s Included in Private Buyouts
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs sm:text-sm text-foreground-muted">
                <li className="flex items-start gap-2">
                  <span className="text-brand-cyan font-bold">✓</span>
                  <span>Dedicated PS5 and PS4 console bays reserved exclusively for your squad</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-brand-cyan font-bold">✓</span>
                  <span>Championship pool tables with tournament cues</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-brand-cyan font-bold">✓</span>
                  <span>Customized Gamer Chow snack & burger platters served hot</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-brand-cyan font-bold">✓</span>
                  <span>Optional bracket coordination by lounge referees for custom tournaments</span>
                </li>
              </ul>
            </Card>

            <Card variant="elevated" className="p-6 border-border/80">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground-subtle mb-2">
                Venue Location
              </h4>
              <p className="text-xs text-foreground-muted leading-relaxed">
                {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? ARENAOS_BUSINESS_INFO.fullAddress : 'A physical venue address has not been configured for this preview.'}.
              </p>
            </Card>
          </div>

          {/* Right Column: Inquiry Form */}
          <div className="lg:col-span-7">
            <Card variant="elevated" className="p-6 sm:p-8 border-border/80">
              <CardHeader className="p-0 pb-4">
                <CardTitle className="text-xl font-display">Event Booking Request</CardTitle>
                <p className="text-xs sm:text-sm text-foreground-muted mt-1">
                  Share your event parameters and we will prepare a tailored proposal.
                </p>
              </CardHeader>

              <CardContent className="p-0 pt-4">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Organizer Name" required htmlFor="event-name">
                      <Input
                        id="event-name"
                        placeholder="e.g. Rahul Singh"
                        value={formData.organizerName}
                        onChange={(e) => setFormData({ ...formData, organizerName: e.target.value })}
                        required
                      />
                    </FormField>

                    <FormField label="Phone Number" required htmlFor="event-phone">
                      <Input
                        id="event-phone"
                        placeholder="e.g. 9876543210"
                        value={formData.contactPhone}
                        onChange={(e) => setFormData({ ...formData, contactPhone: e.target.value })}
                        required
                      />
                    </FormField>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Estimated Group Size" htmlFor="event-size">
                      <Select
                        id="event-size"
                        value={formData.groupSize}
                        onChange={(e) => setFormData({ ...formData, groupSize: e.target.value })}
                      >
                        <option value="4-8">Small Squad (4 – 8 players)</option>
                        <option value="8-12">Medium Group (8 – 12 players)</option>
                        <option value="12-20">Clan Meetup (12 – 20 players)</option>
                        <option value="20+">Full Lounge Buyout (20+ players)</option>
                      </Select>
                    </FormField>

                    <FormField label="Event Type" htmlFor="event-type">
                      <Select
                        id="event-type"
                        value={formData.eventType}
                        onChange={(e) => setFormData({ ...formData, eventType: e.target.value })}
                      >
                        <option value="birthday">Birthday Party</option>
                        <option value="clan">Clan / Squad Esports Cup</option>
                        <option value="college">College Hangout</option>
                        <option value="corporate">Team Bonding</option>
                      </Select>
                    </FormField>
                  </div>

                  <FormField label="Target Date / Timing" htmlFor="event-date">
                    <Input
                      id="event-date"
                      placeholder="e.g. Next Saturday evening, around 5:00 PM"
                      value={formData.datePreference}
                      onChange={(e) => setFormData({ ...formData, datePreference: e.target.value })}
                    />
                  </FormField>

                  <FormField label="Special Requirements or Food Combos" htmlFor="event-notes">
                    <Textarea
                      id="event-notes"
                      rows={3}
                      placeholder="Specify preferred games (FC 24, Tekken), snack requirements, or custom setup..."
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    />
                  </FormField>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      isLoading={isSubmitting}
                      className="w-full sm:w-auto font-bold uppercase tracking-wider px-8"
                    >
                      Request Event Quote →
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      </Section>
    </div>
  );
};
