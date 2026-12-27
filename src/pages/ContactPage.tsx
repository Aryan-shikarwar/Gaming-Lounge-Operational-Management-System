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

export const ContactPage: React.FC = () => {
  const { showToast } = useToast();
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    inquiryType: 'general',
    message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      showToast({
        type: 'warning',
        title: 'Missing Required Fields',
        message: 'Please provide at least your name and phone number.'
      });
      return;
    }

    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      showToast({
        type: 'success',
        title: 'Inquiry Submitted',
        message: 'Thank you! Our lounge team will get in touch shortly.'
      });
      setFormData({
        name: '',
        phone: '',
        email: '',
        inquiryType: 'general',
        message: ''
      });
    }, 600);
  };

  return (
    <div className="flex flex-col w-full py-6 sm:py-10">
      <Section background="transparent">
        <SectionHeading
          badge="GET IN TOUCH"
          badgeVariant="blue"
          title="Contact & Location"
          subtitle="Have a question about station availability, private lounge buyouts, or deploying ArenaOS for your gaming venue? Reach out below."
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 max-w-6xl mx-auto">
          {/* Left Column: Venue Details */}
          <div className="lg:col-span-5 space-y-6">
            <Card variant="elevated" className="p-6 border-border/80">
              <Badge variant="cyan" size="sm">VENUE CONFIGURATION</Badge>
              <h3 className="text-xl font-bold text-white mt-2 font-display">
                {ARENAOS_BUSINESS_INFO.venueName}
              </h3>
              <div className="mt-3 text-sm text-foreground-muted leading-relaxed space-y-1">
                {ARENAOS_BUSINESS_INFO.isAddressConfirmed ? (
                  <p className="text-white font-medium">{ARENAOS_BUSINESS_INFO.fullAddress}</p>
                ) : (
                  <p>Venue address is not configured for this preview. Add a verified address in Admin Settings before publishing.</p>
                )}
              </div>

              {ARENAOS_BUSINESS_INFO.isAddressConfirmed && (
                <div className="mt-6">
                  <a href={ARENAOS_BUSINESS_INFO.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="w-full">
                    <Button variant="primary" size="sm" className="w-full">Open in Google Maps ↗</Button>
                  </a>
                </div>
              )}
            </Card>

            <Card variant="elevated" className="p-6 border-border/80">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground-subtle mb-3">
                Hours & Help Desk
              </h4>
              <div className="space-y-2 text-xs sm:text-sm text-foreground-muted">
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                  <span>Operating Schedule:</span>
                  <span className="font-semibold text-white/90 font-mono text-xs">
                    {ARENAOS_BUSINESS_INFO.isHoursConfirmed ? ARENAOS_BUSINESS_INFO.openingHoursDisplay : 'Not configured'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Reception Desk:</span>
                  <span className="text-brand-cyan font-medium">Venue contact not configured</span>
                </div>
              </div>
              <p className="text-[11px] text-foreground-subtle italic border-t border-border/40 pt-3 mt-3">
                * Venue address, operating hours, and support channels are dynamically configurable in Lounge Settings.
              </p>
            </Card>
          </div>

          {/* Right Column: Inquiry Form */}
          <div className="lg:col-span-7">
            <Card variant="elevated" className="p-6 sm:p-8 border-border/80">
              <CardHeader className="p-0 pb-4">
                <CardTitle className="text-xl font-display">Send an Inquiry</CardTitle>
                <p className="text-xs sm:text-sm text-foreground-muted mt-1">
                  Fill out the form below and our staff will respond promptly.
                </p>
              </CardHeader>

              <CardContent className="p-0 pt-4">
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Full Name" required htmlFor="contact-name">
                      <Input
                        id="contact-name"
                        placeholder="e.g. Aarav Sharma"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                      />
                    </FormField>

                    <FormField label="Phone Number" required htmlFor="contact-phone">
                      <Input
                        id="contact-phone"
                        placeholder="e.g. 9876543210"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        required
                      />
                    </FormField>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label="Email Address (Optional)" htmlFor="contact-email">
                      <Input
                        id="contact-email"
                        type="email"
                        placeholder="e.g. aarav@example.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      />
                    </FormField>

                    <FormField label="Inquiry Type" htmlFor="contact-type">
                      <Select
                        id="contact-type"
                        value={formData.inquiryType}
                        onChange={(e) => setFormData({ ...formData, inquiryType: e.target.value })}
                      >
                        <option value="general">General Question</option>
                        <option value="booking">Station Booking Query</option>
                        <option value="tournaments">Tournament Registration</option>
                        <option value="party">Group / Birthday Party Buyout</option>
                      </Select>
                    </FormField>
                  </div>

                  <FormField label="Message or Special Requests" htmlFor="contact-message">
                    <Textarea
                      id="contact-message"
                      rows={4}
                      placeholder="Tell us what stations, timing, or details you need..."
                      value={formData.message}
                      onChange={(e) => setFormData({ ...formData, message: e.target.value })}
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
                      Submit Inquiry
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
